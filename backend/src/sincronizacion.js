// Reglas de transición de estado del pedido y aplicación de cambios
// que llegan de la cola sin conexión del repartidor.
//
// Regla única de conflicto: el cambio se valida contra el estado actual del servidor.
// Si es válido se aplica y la versión anterior se guarda en Auditoría; si no, se rechaza
// y se devuelve la versión del servidor (la ruta responde 409).

const crypto = require("node:crypto");
const { sinSecretos } = require("./claveEntrega");
const { EstadoPedido } = require("@prisma/client");
const { esFechaPosible } = require("./entrada");
const { regresarExistencias } = require("./existencias");

// Clave de entrega: se valida solo en el servidor. Con 3 intentos fallidos se bloquea
// hasta que el administrador la desbloquee.
const MAX_INTENTOS_CLAVE = 3;
const LARGO_MOTIVO = 300; // el mismo que frontend/src/pantallas/FormularioMotivo.jsx
const RAZON_CLAVE_INCORRECTA = "clave incorrecta";
const RAZON_CLAVE_BLOQUEADA = "clave bloqueada: avisa a la plataforma";
const RAZON_FALTA_CLAVE = "falta la clave de entrega";
const RAZON_FALTA_EDAD = "falta confirmar que viste una identificación de quien lo recibe";
const CAUSA_IMPAGO = "IMPAGO"; // el cliente no pagó
const CAUSA_AUSENTE = "AUSENTE"; // no salió a recibirlo, y ya se le esperó
const CAUSA_MENOR = "MENOR"; // lleva alcohol, y quien lo recibe es menor de edad o no se identificó
/** Las que puede mandar el repartidor al cancelar. */
const CAUSAS_REPARTIDOR = Object.freeze([CAUSA_IMPAGO, CAUSA_AUSENTE, CAUSA_MENOR]);

const ESTADOS = Object.freeze(Object.values(EstadoPedido));

const TRANSICIONES = Object.freeze({
  PENDIENTE: Object.freeze(["ASIGNADO"]), // al tomar el pedido
  ASIGNADO: Object.freeze(["RECOGIDO", "PENDIENTE", "CANCELADO"]), // PENDIENTE: lo suelta y regresa a la lista
  RECOGIDO: Object.freeze(["ENTREGADO", "CANCELADO"]),
});

class ErrorPedidoNoEncontrado extends Error {
  constructor(pedidoId) {
    super(`Pedido ${pedidoId} no encontrado`);
    this.name = "ErrorPedidoNoEncontrado";
    this.pedidoId = pedidoId;
  }
}

class ErrorCambioInvalido extends TypeError {
  constructor(mensaje) {
    super(mensaje);
    this.name = "ErrorCambioInvalido";
  }
}

/** PostgreSQL no acepta el carácter nulo ni un emoji partido, que puede salir del recorte. Un motivo largo se recorta: rechazarlo dejaría atorado un cambio que se hizo sin señal. */
const limpiarMotivo = (motivo) => motivo.replaceAll("\0", "").trim().slice(0, LARGO_MOTIVO).toWellFormed().trim();

function tieneMotivo(motivo) {
  return typeof motivo === "string" && motivo.trim().length > 0;
}

/**
 * Función pura. Devuelve null si la transición es válida, o el motivo del rechazo.
 */
function razonRechazo(estadoActual, estadoNuevo, motivoCancelacion) {
  if (!ESTADOS.includes(estadoActual)) return `Estado actual desconocido: ${estadoActual}`;
  if (!ESTADOS.includes(estadoNuevo)) return `Estado nuevo desconocido: ${estadoNuevo}`;
  const permitidos = TRANSICIONES[estadoActual] || [];
  if (!permitidos.includes(estadoNuevo)) return `Transición no permitida: ${estadoActual} → ${estadoNuevo}`;
  if (estadoNuevo === "CANCELADO" && !tieneMotivo(motivoCancelacion)) return "La cancelación requiere motivo";
  if (estadoNuevo === "PENDIENTE" && !tieneMotivo(motivoCancelacion)) return "Para soltar el pedido falta el motivo";
  return null;
}

/** Función pura: true si se puede pasar de estadoActual a estadoNuevo. */
function transicionValida(estadoActual, estadoNuevo, motivoCancelacion) {
  return razonRechazo(estadoActual, estadoNuevo, motivoCancelacion) === null;
}

/** Al tomar, el pedido no debe tener repartidor; en los demás cambios debe ser del repartidor que envía. */
function razonPropiedad(pedido, estadoNuevo, repartidorId) {
  if (estadoNuevo === "ASIGNADO") {
    return pedido.repartidorId === null ? null : "El pedido ya tiene repartidor";
  }
  return pedido.repartidorId === repartidorId ? null : "El pedido no está asignado a este repartidor";
}

/** El impago bloquea al cliente: solo vale si el repartidor iba a cobrarle, con el pedido ya recogido. */
function razonImpago(pedido, { causa }) {
  if (causa !== CAUSA_IMPAGO) return null;
  return pedido.estado === "RECOGIDO" && pedido.metodoPago === "EFECTIVO" ? null : "Solo se marca que no pagó en un pedido en efectivo ya recogido";
}

/** La hora que cuenta es la del servidor. El plazo empezó al avisarle al cliente (src/rutas/esperaCliente.js). */
function razonAusente(pedido, { causa }, ahora) {
  if (causa !== CAUSA_AUSENTE) return null;
  if (pedido.estado !== "RECOGIDO" || pedido.esperaHasta === null) return "Primero avisa que el cliente no sale";
  return pedido.esperaHasta <= ahora ? null : "Todavía no termina el tiempo de espera";
}

/** Sin espera y sin bloquear al cliente: solo si el pedido lleva alcohol y ya lo recogió. */
function razonMenor(pedido, { causa }) {
  if (causa !== CAUSA_MENOR) return null;
  return pedido.estado === "RECOGIDO" && pedido.requiereEdad ? null : "Solo se marca en un pedido con alcohol ya recogido";
}

/** Compara claves en tiempo constante. */
function claveCoincide(recibida, guardada) {
  const a = Buffer.from(String(recibida).trim());
  const b = Buffer.from(String(guardada).trim());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function validarCambio(cambio) {
  if (cambio === null || typeof cambio !== "object") throw new ErrorCambioInvalido("Cambio inválido");
  const { idCambio, pedidoId, repartidorId, estadoNuevo, creadoEnCliente, motivoCancelacion, claveEntrega } = cambio;
  if (claveEntrega !== undefined && claveEntrega !== null && typeof claveEntrega !== "string") {
    throw new ErrorCambioInvalido("claveEntrega debe ser texto");
  }
  if (typeof idCambio !== "string" || idCambio.trim() === "" || idCambio.length > 100 || idCambio.includes("\0") || !idCambio.isWellFormed()) {
    throw new ErrorCambioInvalido("idCambio debe ser un texto de 1 a 100 caracteres");
  }
  if (!Number.isSafeInteger(pedidoId) || pedidoId <= 0) throw new ErrorCambioInvalido("pedidoId inválido");
  if (!Number.isSafeInteger(repartidorId) || repartidorId <= 0) throw new ErrorCambioInvalido("repartidorId inválido");
  if (!ESTADOS.includes(estadoNuevo)) throw new ErrorCambioInvalido(`estadoNuevo inválido: ${estadoNuevo}`);
  if (motivoCancelacion !== undefined && motivoCancelacion !== null && typeof motivoCancelacion !== "string") {
    throw new ErrorCambioInvalido("motivoCancelacion debe ser texto");
  }
  if (cambio.causa !== undefined && cambio.causa !== null && (!CAUSAS_REPARTIDOR.includes(cambio.causa) || estadoNuevo !== "CANCELADO")) {
    throw new ErrorCambioInvalido("causa inválida");
  }
  const fecha = new Date(creadoEnCliente);
  if (creadoEnCliente === undefined || creadoEnCliente === null || !esFechaPosible(fecha)) {
    throw new ErrorCambioInvalido("creadoEnCliente debe ser una fecha válida");
  }
  return fecha;
}

/**
 * Devuelve null si la clave es correcta, o { razon, pedido } si se rechaza.
 * Una clave incorrecta suma un intento (y bloquea al llegar a MAX_INTENTOS_CLAVE) y queda en Auditoría.
 * Falta de clave no cuenta como intento. También la usa el negocio con los pedidos que se recogen (src/recoger.js).
 * @param usuario quién la escribió, para Auditoría: "repartidor:5"
 */
async function revisarClave(tx, pedido, claveRecibida, usuario) {
  if (pedido.claveBloqueada) return { razon: RAZON_CLAVE_BLOQUEADA, pedido };
  if (!tieneMotivo(claveRecibida)) return { razon: RAZON_FALTA_CLAVE, pedido };
  if (claveCoincide(claveRecibida, pedido.claveEntrega)) return null;

  const intentosClave = pedido.intentosClave + 1;
  const claveBloqueada = intentosClave >= MAX_INTENTOS_CLAVE;
  const actualizado = await tx.pedido.update({
    where: { id: pedido.id },
    data: { intentosClave, claveBloqueada },
  });
  await tx.auditoria.create({
    data: {
      entidad: "Pedido",
      entidadId: String(pedido.id),
      accion: claveBloqueada ? "CLAVE_INCORRECTA (bloqueada)" : "CLAVE_INCORRECTA",
      valorAnterior: { intentosClave: pedido.intentosClave, claveBloqueada: pedido.claveBloqueada },
      valorNuevo: { intentosClave, claveBloqueada },
      usuario,
    },
  });
  return { razon: RAZON_CLAVE_INCORRECTA, pedido: actualizado };
}

/** No puede volver a pedir en la app hasta que el administrador lo desbloquee (rutas/admin/clientes.js). */
async function bloquearPorImpago(tx, { id: pedidoId, clienteId, ausente }, repartidorId) {
  const { count } = await tx.cliente.updateMany({ where: { id: clienteId, bloqueadoPorImpago: false }, data: { bloqueadoPorImpago: true } });
  if (count === 0) return;
  await tx.auditoria.create({
    data: {
      entidad: "Cliente",
      entidadId: String(clienteId),
      accion: ausente ? "BLOQUEO_AUSENTE" : "BLOQUEO_IMPAGO",
      valorAnterior: { bloqueadoPorImpago: false },
      valorNuevo: { bloqueadoPorImpago: true, pedidoId },
      usuario: `repartidor:${repartidorId}`,
    },
  });
}

/**
 * Aplica un cambio de estado dentro de una transacción de Prisma.
 * Debe llamarse dentro de prisma.$transaction(tx => aplicarCambio(tx, cambio)).
 *
 * @param tx cliente de transacción de Prisma
 * @param {{idCambio:string, pedidoId:number, repartidorId:number, estadoNuevo:string,
 *          motivoCancelacion?:string, causa?:"IMPAGO"|"AUSENTE"|"MENOR", claveEntrega?:string,
 *          edadConfirmada?:boolean, creadoEnCliente:string|Date}} cambio
 * @param ahora hora del servidor: la del teléfono puede estar mal o ser de hace rato
 * @returns {Promise<{resultado:"APLICADO"|"RECHAZADO", pedido:object, repetido:boolean, razon?:string}>}
 * @throws {ErrorCambioInvalido} si el cambio está mal formado
 * @throws {ErrorPedidoNoEncontrado} si el pedido no existe
 */
async function aplicarCambio(tx, cambio, ahora = new Date()) {
  const creadoEnCliente = validarCambio(cambio);
  const { idCambio, pedidoId, repartidorId, estadoNuevo } = cambio;
  const motivo = tieneMotivo(cambio.motivoCancelacion) ? limpiarMotivo(cambio.motivoCancelacion) : null;

  // Bloquea la fila del pedido: los cambios concurrentes al mismo pedido se aplican uno por uno,
  // y cada uno se valida contra el estado que dejó el anterior.
  const bloqueado = await tx.$queryRaw`SELECT id FROM pedidos WHERE id = ${pedidoId} FOR UPDATE`;
  if (bloqueado.length === 0) throw new ErrorPedidoNoEncontrado(pedidoId);

  const pedido = await tx.pedido.findUnique({ where: { id: pedidoId } });

  // Envío repetido: se devuelve el resultado guardado sin aplicar nada.
  const previo = await tx.cambioSincronizado.findUnique({ where: { idCambio } });
  if (previo) {
    if (previo.pedidoId !== pedidoId) throw new ErrorCambioInvalido(`idCambio ${idCambio} ya se usó con otro pedido`);
    return { resultado: previo.resultado, pedido, repetido: true, ...(previo.razon ? { razon: previo.razon } : {}) };
  }

  const registro = {
    idCambio,
    pedidoId,
    repartidorId,
    estadoAnterior: pedido.estado,
    estadoNuevo,
    creadoEnCliente,
  };

  const razon = razonRechazo(pedido.estado, estadoNuevo, motivo) || razonPropiedad(pedido, estadoNuevo, repartidorId) || razonImpago(pedido, cambio) || razonAusente(pedido, cambio, ahora) || razonMenor(pedido, cambio);
  if (razon) {
    await tx.cambioSincronizado.create({ data: { ...registro, resultado: "RECHAZADO", razon } });
    return { resultado: "RECHAZADO", pedido, repetido: false, razon };
  }

  // Clave de entrega (solo al pasar a ENTREGADO). Se revisa después de la transición
  // para no contar intentos en cambios que de todos modos serían inválidos.
  if (estadoNuevo === "ENTREGADO") {
    // La edad va antes que la clave: sin ella no se gasta un intento.
    const sinEdad = pedido.requiereEdad && cambio.edadConfirmada !== true ? { razon: RAZON_FALTA_EDAD, pedido } : null;
    const rechazo = sinEdad ?? await revisarClave(tx, pedido, cambio.claveEntrega, `repartidor:${repartidorId}`);
    if (rechazo) {
      await tx.cambioSincronizado.create({ data: { ...registro, resultado: "RECHAZADO", razon: rechazo.razon } });
      return { resultado: "RECHAZADO", pedido: rechazo.pedido, repetido: false, razon: rechazo.razon };
    }
  }

  const datos = { estado: estadoNuevo, confirmarAntesDe: null, atoradoEn: null };
  const suelta = estadoNuevo === "PENDIENTE";
  // Uno asignado en automático que no confirmó nunca fue suyo: los plazos del cliente no empiezan otra vez (src/repartir.js).
  if (suelta) Object.assign(datos, { repartidorId: null, asignadoEn: null, ...(pedido.confirmarAntesDe === null ? { soltadoEn: ahora, avisoRepartidorEn: null } : {}) });
  if (estadoNuevo === "ASIGNADO") datos.repartidorId = repartidorId;
  if (estadoNuevo === "RECOGIDO") datos.recogidoEn = ahora;
  if (estadoNuevo === "ENTREGADO") Object.assign(datos, { entregadoEn: ahora, ...(pedido.requiereEdad ? { edadRevisadaEn: ahora } : {}) });
  if (estadoNuevo === "CANCELADO") {
    datos.motivoCancelacion = motivo;
    // El negocio ya entregó los productos: el administrador decide quién los absorbe (rutas/admin/pedidos.js).
    datos.porResolver = pedido.estado === "RECOGIDO" && pedido.metodoPago === "TARJETA";
    datos.impago = cambio.causa === CAUSA_IMPAGO;
    datos.ausente = cambio.causa === CAUSA_AUSENTE;
    datos.menor = cambio.causa === CAUSA_MENOR;
  }

  const actualizado = await tx.pedido.update({ where: { id: pedidoId }, data: datos });
  if (estadoNuevo === "CANCELADO" && pedido.estado === "ASIGNADO") await regresarExistencias(tx, pedidoId); // no salió del negocio

  await tx.auditoria.create({
    data: {
      entidad: "Pedido",
      entidadId: String(pedidoId),
      accion: `CAMBIO_ESTADO ${pedido.estado} → ${estadoNuevo}`,
      valorAnterior: sinSecretos(pedido),
      valorNuevo: { ...sinSecretos(actualizado), ...(suelta ? { motivo } : {}) },
      usuario: `repartidor:${repartidorId}`,
    },
  });
  // En efectivo el repartidor ya había pagado los productos. Con tarjeta, el pago del cliente lo decide el administrador.
  const sinCobrar = actualizado.impago || (actualizado.ausente && actualizado.metodoPago === "EFECTIVO");
  if (sinCobrar && actualizado.clienteId !== null) await bloquearPorImpago(tx, actualizado, repartidorId);
  await tx.cambioSincronizado.create({ data: { ...registro, resultado: "APLICADO", razon: null } });

  return { resultado: "APLICADO", pedido: actualizado, repetido: false };
}

module.exports = {
  TRANSICIONES,
  MAX_INTENTOS_CLAVE,
  RAZON_CLAVE_INCORRECTA,
  RAZON_CLAVE_BLOQUEADA,
  RAZON_FALTA_CLAVE,
  RAZON_FALTA_EDAD,
  CAUSAS_REPARTIDOR,
  transicionValida,
  razonRechazo,
  aplicarCambio,
  revisarClave,
  ErrorPedidoNoEncontrado,
  ErrorCambioInvalido,
};
