// Eliminar la cuenta desde la app o la web. El cliente y el solicitante, al momento; el repartidor y el negocio lo piden
// y el administrador la cierra al saldar cuentas (src/cierreCuentas.js). Se conservan montos, fechas y cortes, sin datos personales.

const { bloquearRecurso } = require("./bloqueos");
const { bloquearCredencial, confirmarIdentidad, formasDeEntrar } = require("./credenciales");
const { guardarUsosEliminados } = require("./cupones");
const { ErrorEntrada } = require("./entrada");
const { hashTelefono } = require("./ine");
const { leerSaldo } = require("./saldoCliente");

const ELIMINADA = "Cuenta eliminada";
const OCULTO = "[eliminado]";
const TERMINADOS = ["ENTREGADO", "CANCELADO", "RECHAZADO", "DEVUELTO"];
// Una cuenta con muchos pedidos tarda más que el límite normal de Prisma.
const TRANSACCION = { timeout: 60_000, maxWait: 10_000 };

// Campos con datos personales en las copias de Auditoria. Los textos libres se revisan aparte.
const CAMPOS_PEDIDO = ["clienteNombre", "clienteTelefono", "clienteDireccion", "destinoLatitud", "destinoLongitud", "notas", "receptorNombre", "receptorTelefono"];

const escapar = (texto) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** @param datos nombres y teléfonos de la persona @returns (texto) => el texto sin ellos. null pasa igual */
function crearOcultador(datos) {
  const partes = [...new Set(datos.filter((d) => typeof d === "string").map((d) => d.trim()))]
    .filter((d) => d.length >= 3)
    .sort((a, b) => b.length - a.length)
    .map((d) => (/^\d+$/.test(d) ? [...d].join("[\\s.-]*") : escapar(d)));
  if (partes.length === 0) return (texto) => texto;
  const patron = new RegExp(`(?<![\\p{L}\\p{N}])(?:${partes.join("|")})(?![\\p{L}\\p{N}])`, "giu");
  return (texto) => (typeof texto === "string" ? texto.replace(patron, OCULTO) : texto);
}

/** Copia del JSON con esos campos en null y sin los datos en los demás textos. */
function limpiarJson(valor, campos, ocultar) {
  if (Array.isArray(valor)) return valor.map((v) => limpiarJson(v, campos, ocultar));
  if (valor === null || typeof valor !== "object") return ocultar(valor);
  return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, campos.includes(k) ? null : limpiarJson(v, campos, ocultar)]));
}

/** La bitácora conserva qué pasó y cuándo. */
async function limpiarAuditoria(tx, entidad, ids, campos, ocultar) {
  if (ids.length === 0) return;
  const filas = await tx.auditoria.findMany({ where: { entidad, entidadId: { in: ids.map(String) } } });
  for (const { id, valorAnterior, valorNuevo } of filas) {
    const data = {};
    for (const [campo, valor] of Object.entries({ valorAnterior, valorNuevo })) {
      if (valor === null) continue;
      const limpio = limpiarJson(valor, campos, ocultar);
      if (JSON.stringify(limpio) !== JSON.stringify(valor)) data[campo] = limpio;
    }
    if (Object.keys(data).length > 0) await tx.auditoria.update({ where: { id }, data });
  }
}

/** Reescribe los textos libres que mencionan a la persona. @param filas con id y esos campos */
async function ocultarTextos(modelo, filas, campos, ocultar) {
  for (const fila of filas) {
    const cambios = Object.fromEntries(campos.map((c) => [c, ocultar(fila[c])]).filter(([c, v]) => v !== fila[c]));
    if (Object.keys(cambios).length > 0) await modelo.update({ where: { id: fila.id }, data: cambios });
  }
}

/** Los que mandó desde la página pública, sin cuenta: se reconocen por su teléfono o su correo. */
async function borrarMensajesContacto(tx, datos) {
  const suyos = datos.filter(Boolean);
  await tx.mensajeContacto.deleteMany({ where: { OR: [{ telefono: { in: suyos } }, { correo: { in: suyos } }] } });
}

/** Borra esas cuentas de acceso, con sus sesiones y los códigos enviados a su correo. */
async function borrarCredenciales(tx, donde) {
  const cuentas = await tx.credencial.findMany({ where: donde, select: { correo: true } });
  await tx.verificacionCorreo.deleteMany({ where: { correo: { in: cuentas.map((c) => c.correo).filter(Boolean) } } });
  await tx.credencial.deleteMany({ where: donde });
}

// --- Cliente ---

/** @returns por qué todavía no puede eliminarla, en textos para él */
async function pendientesCliente(cliente, clienteId) {
  const pendientes = [];
  if ((await cliente.pedido.count({ where: { clienteId, estado: { notIn: TERMINADOS } } })) > 0) pendientes.push("Tienes un pedido en curso");
  if ((await cliente.pedido.count({ where: { clienteId, porResolver: true } })) > 0) pendientes.push("Estamos revisando un pedido que pagaste con tarjeta");
  if ((await cliente.reporteSoporte.count({ where: { clienteId, estado: "ABIERTO" } })) > 0) pendientes.push("Tienes un reporte sin resolver");
  const porDevolver =
    (await cliente.reembolso.count({ where: { clienteId, hechoEn: null } })) +
    (await cliente.pago.count({ where: { quitado: { gt: 0 }, quitadoDevueltoEn: null, pedido: { clienteId } } })) +
    // Cancelado o rechazado con el cobro todavía sin devolver (src/pagos).
    (await cliente.pago.count({
      where: { estado: "APROBADO", montoDevuelto: null, pedido: { clienteId, estado: { in: ["CANCELADO", "RECHAZADO"] }, porResolver: false, OR: [{ causaCancelacion: null }, { causaCancelacion: { not: "CLIENTE" } }] } },
    }));
  if (porDevolver > 0) pendientes.push("Falta que se complete una devolución a tu tarjeta");
  return pendientes;
}

async function eliminarCliente(tx, clienteId, { aceptaPerderSaldo, ahora }) {
  // Misma fila que bloquea hacer un pedido.
  await tx.$queryRaw`SELECT id FROM clientes WHERE id = ${clienteId} FOR UPDATE`;
  const cliente = await tx.cliente.findUnique({ where: { id: clienteId }, include: { credencial: { select: { id: true, correo: true } } } });
  if (cliente.eliminadaEn !== null) return;
  const pendientes = await pendientesCliente(tx, clienteId);
  if (pendientes.length > 0) throw new ErrorEntrada(`Todavía no puedes eliminar tu cuenta. ${pendientes.join(". ")}`, 409, { pendientes });
  const saldoCentavos = await leerSaldo(tx, clienteId);
  if (saldoCentavos > 0 && !aceptaPerderSaldo) throw new ErrorEntrada("Tienes saldo a tu favor. Confirma que aceptas perderlo", 409, { saldoCentavos });

  // Bloqueado: queda solo la huella de su teléfono, para que no evada el bloqueo con otra cuenta.
  if (cliente.telefono !== null && (cliente.bloqueadoPorImpago || cliente.motivoBloqueo !== null)) {
    const hash = hashTelefono(cliente.telefono);
    const datos = { impago: cliente.bloqueadoPorImpago, manual: cliente.motivoBloqueo !== null };
    await tx.telefonoBloqueado.upsert({ where: { hash }, create: { hash, ...datos, creadoEn: ahora }, update: datos });
  }

  // Sin teléfono nunca pudo pedir.
  if (cliente.telefono !== null) await guardarUsosEliminados(tx, { clienteId, telefono: cliente.telefono, ahora });

  const pedidos = await tx.pedido.findMany({
    where: { clienteId },
    select: { id: true, clienteNombre: true, clienteTelefono: true, receptorNombre: true, receptorTelefono: true, motivoCancelacion: true, motivoRechazo: true },
  });
  const ids = pedidos.map((p) => p.id);
  const ocultar = crearOcultador([cliente.nombre, cliente.telefono, ...pedidos.flatMap((p) => [p.clienteNombre, p.clienteTelefono, p.receptorNombre, p.receptorTelefono])]);
  const dePedidos = { pedidoId: { in: ids } };

  await ocultarTextos(tx.pedido, pedidos, ["motivoCancelacion", "motivoRechazo"], ocultar);
  await tx.pedido.updateMany({
    where: { clienteId },
    data: {
      clienteNombre: ELIMINADA, clienteTelefono: "", clienteDireccion: "", destinoLatitud: null, destinoLongitud: null,
      notas: null, receptorNombre: null, receptorTelefono: null, tokenCliente: null, claveEntrega: "", anonimizadoEn: ahora,
    },
  });
  await tx.pedidoProducto.updateMany({ where: dePedidos, data: { notas: null } });
  await tx.mensajeChat.deleteMany({ where: dePedidos });
  await tx.calificacion.updateMany({ where: dePedidos, data: { comentario: null } }); // las estrellas sí cuentan
  await ocultarTextos(tx.reclamo, await tx.reclamo.findMany({ where: dePedidos }), ["motivo", "evidencia"], ocultar);

  const propios = await tx.reporteSoporte.findMany({ where: { clienteId }, select: { id: true } });
  await tx.foto.deleteMany({ where: { reporte: { clienteId } } });
  await tx.reporteSoporte.updateMany({ where: { clienteId }, data: { descripcion: ELIMINADA, respuesta: ELIMINADA } });
  const ajenos = await tx.reporteSoporte.findMany({ where: { ...dePedidos, clienteId: null }, select: { id: true, descripcion: true, respuesta: true } });
  await ocultarTextos(tx.reporteSoporte, ajenos, ["descripcion", "respuesta"], ocultar);

  await limpiarAuditoria(tx, "Pedido", ids, CAMPOS_PEDIDO, ocultar);
  await limpiarAuditoria(tx, "Cliente", [clienteId], ["nombre", "telefono", "motivo"], ocultar);
  await limpiarAuditoria(tx, "ReporteSoporte", [...propios, ...ajenos].map((r) => r.id), ["descripcion", "respuesta"], ocultar);

  await borrarMensajesContacto(tx, [cliente.telefono, cliente.credencial?.correo]);
  await tx.direccionCliente.deleteMany({ where: { clienteId } });
  await tx.favoritoCliente.deleteMany({ where: { clienteId } });
  await borrarCredenciales(tx, { clienteId });
  await tx.cliente.update({ where: { id: clienteId }, data: { nombre: ELIMINADA, telefono: "", estado: "BAJA", motivoBloqueo: null, eliminadaEn: ahora } });
  await tx.auditoria.create({
    data: { entidad: "Cliente", entidadId: String(clienteId), accion: "CUENTA ELIMINADA", valorNuevo: { saldoPerdidoCentavos: Math.max(0, saldoCentavos) }, usuario: `cliente:${clienteId}` },
  });
}

/** Quien verifica un teléfono bloqueado sigue bloqueado, aunque su cuenta sea otra. @returns los campos que cambian del cliente */
async function heredarBloqueo(tx, telefono) {
  const hash = hashTelefono(telefono);
  const anterior = await tx.telefonoBloqueado.findUnique({ where: { hash } });
  if (!anterior) return {};
  await tx.telefonoBloqueado.delete({ where: { hash } });
  return {
    ...(anterior.impago && { bloqueadoPorImpago: true }),
    ...(anterior.manual && { motivoBloqueo: "Ya estaba bloqueado cuando eliminó su cuenta anterior" }),
  };
}

/** GET /eliminacion: qué le falta y cuánto saldo pierde. DELETE /: la elimina con su contraseña o con Google. */
function registrarEliminacionCliente(router, prisma, { ahora, google = null }) {
  router.get("/eliminacion", async (req, res) => {
    const { id } = req.cliente;
    const { conContrasena, conGoogle } = await formasDeEntrar(prisma, { clienteId: id });
    res.json({ ok: true, pendientes: await pendientesCliente(prisma, id), saldoCentavos: Math.max(0, await leerSaldo(prisma, id)), conContrasena, conGoogle });
  });

  router.delete("/", async (req, res) => {
    const clienteId = req.cliente.id;
    const { aceptaPerderSaldo, ...prueba } = req.body ?? {};
    await confirmarIdentidad(prisma, google, { rol: "CLIENTE", clienteId }, prueba, ahora());
    await prisma.$transaction((tx) => eliminarCliente(tx, clienteId, { aceptaPerderSaldo: aceptaPerderSaldo === true, ahora: ahora() }), TRANSACCION);
    res.json({ ok: true });
  });
}

// --- Solicitante: todavía no tiene pedidos ni cuentas ---

async function eliminarSolicitante(prisma, google, credencialId, prueba, ahora) {
  await confirmarIdentidad(prisma, google, { id: credencialId }, prueba, ahora);
  await prisma.$transaction(async (tx) => {
    await bloquearRecurso(tx, "solicitudes"); // no a la vez que se envía o se aprueba
    const credencial = await bloquearCredencial(tx, credencialId);
    if (!credencial) return;
    if (credencial.rol !== "SOLICITANTE") throw new ErrorEntrada("Tu cuenta ya se aprobó. Vuelve a entrar", 409);
    const solicitudes = await tx.solicitud.findMany({ where: { credencialId }, select: { id: true, nombre: true, telefono: true, contacto: true } });
    const ocultar = crearOcultador([credencial.telefonoAcceso, credencial.correo, ...solicitudes.flatMap((s) => [s.nombre, s.telefono, s.contacto])]);
    await limpiarAuditoria(tx, "Solicitud", solicitudes.map((s) => s.id), [], ocultar);
    await borrarMensajesContacto(tx, [credencial.telefonoAcceso, credencial.correo, ...solicitudes.map((s) => s.telefono)]);
    await tx.solicitud.deleteMany({ where: { credencialId } }); // con sus fotos
    await borrarCredenciales(tx, { id: credencialId });
    await tx.auditoria.create({ data: { entidad: "Credencial", entidadId: String(credencialId), accion: "CUENTA ELIMINADA", usuario: `solicitante:${credencialId}` } });
  }, TRANSACCION);
}

module.exports = {
  ELIMINADA, TERMINADOS, TRANSACCION, crearOcultador, borrarCredenciales, borrarMensajesContacto, limpiarAuditoria, ocultarTextos, pendientesCliente, heredarBloqueo, registrarEliminacionCliente, eliminarSolicitante,
};
