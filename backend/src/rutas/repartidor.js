// Rutas de la pantalla del repartidor: /api/repartidor/...

const express = require("express");
const { ESTADOS_ACTIVOS, MAX_PEDIDOS_ACTIVOS } = require("../limites");
const { encolarRepartidor, POR_TOMAR, tomarPedido } = require("../tomarPedido");
const { registrarAvisos } = require("./avisosRepartidor");
const { exigirApp } = require("../middleware/exigirApp");
const { identificarRepartidor } = require("../middleware/identificarRepartidor");
const { aplicarCambio, CAUSAS_REPARTIDOR, ErrorCambioInvalido, ErrorPedidoNoEncontrado, RAZON_CLAVE_INCORRECTA } = require("../sincronizacion");
const { calcularCierreDia } = require("../calculos/cierre");
const { validarPunto } = require("../calculos/distancia");
const { estadoLlegada } = require("../calculos/llegada");
const { avisarCliente } = require("../avisos/avisarCliente");
const { pedidoNegocio } = require("../avisos/destinos");
const { aCentavos, aPesos } = require("../calculos/dinero");
const { montosPedido } = require("../calculos/montosPedido");
const { contarSinLeer } = require("../chat");
const { capitalRequerido, leerCapital } = require("../capitalRepartidor");
const { leerCuenta } = require("../cuentaRepartidor");
const { puedeTomarPorDeuda, revisarDeuda } = require("../calculos/deuda");
const { leerDeuda, leerTopeDeuda } = require("../deudaRepartidor");
const { ErrorEntrada, fechaISO, leerDia, leerId } = require("../entrada");
const { exigirDisponible, registrarDisponibilidad } = require("./disponibilidadRepartidor");
const { exigirPerfil, registrarPerfil } = require("./perfilRepartidor");
const { registrarChat } = require("./chat");
const { registrarClabe } = require("./clabeRepartidor");
const { registrarDepositos } = require("./depositosRepartidor");
const { registrarInvitacion } = require("./invitacionRepartidor");
const { registrarGanancias } = require("./gananciasRepartidor");
const { registrarDemanda } = require("./demandaRepartidor");
const { esPropio, leerTelefonos } = require("../pedidoPropio");
const { registrarSolicitudEliminacion } = require("../cierreCuentas");
const { registrarRevisiones } = require("../revisiones");
const { registrarSeguro } = require("../seguro");
const { registrarEmergencia } = require("./emergencia");
const { registrarEspera } = require("./esperaCliente");
const { registrarSoporte } = require("./soporte");

// Regla de negocio: máximo 2 pedidos simultáneos por repartidor.
// PENDIENTE: suelta el pedido antes de recogerlo.
const ESTADOS_SINCRONIZABLES = ["RECOGIDO", "ENTREGADO", "CANCELADO", "PENDIENTE"];
const MAX_CAMBIOS_POR_LOTE = 100;

const INCLUIR_RESTAURANTE = { restaurante: { select: { id: true, nombre: true, direccion: true, contacto: true, latitud: true, longitud: true } } };

/** ubicacion: para abrir la ruta; null si el negocio no la ha marcado. */
const presentarNegocio = ({ latitud, longitud, ...negocio }) => ({
  ...negocio,
  ubicacion: latitud === null || longitud === null ? null : { latitud: Number(latitud), longitud: Number(longitud) },
});

/**
 * Pedido asignado, para el repartidor dueño. Lista blanca de campos:
 * nunca incluye claveEntrega, tokenCliente, intentosClave ni la comisión del restaurante.
 */
/** De los pedidos de la app: cómo pagó, notas, el punto exacto de entrega y quién lo recibe si no es quien lo pidió. */
function datosApp(p) {
  return {
    origen: p.origen,
    metodoPago: p.metodoPago,
    requiereEdad: p.requiereEdad === true, // lleva alcohol: revisa una identificación al entregarlo
    notas: p.notas ?? null,
    receptor: p.receptorNombre == null ? null : { nombre: p.receptorNombre, telefono: p.receptorTelefono },
    programadoPara: p.programadoPara?.toISOString() ?? null,
    destino: p.destinoLatitud == null ? null : { latitud: Number(p.destinoLatitud), longitud: Number(p.destinoLongitud) },
  };
}

function presentarPedido(p) {
  return {
    id: p.id,
    estado: p.estado,
    dia: fechaISO(p.dia),
    repartidorId: p.repartidorId,
    restaurante: p.restaurante ? presentarNegocio(p.restaurante) : undefined,
    clienteNombre: p.clienteNombre,
    clienteTelefono: p.clienteTelefono,
    clienteDireccion: p.clienteDireccion,
    distanciaKm: p.distanciaKm.toFixed(2),
    listoEn: p.listoEn?.toISOString() ?? null, // el negocio avisó que ya está; null: no avisó
    codigoRecogida: p.estado === "ASIGNADO" ? p.codigoRecogida : null, // el negocio ve el mismo
    confirmarAntesDe: p.confirmarAntesDe?.toISOString() ?? null, // se le asignó en automático y falta que diga que va
    esperaHasta: p.esperaHasta?.toISOString() ?? null, // avisó que el cliente no sale
    motivoCancelacion: p.motivoCancelacion,
    claveBloqueada: p.claveBloqueada,
    pagadoAnticipado: p.pagadoAnticipado,
    actualizadoEn: p.actualizadoEn.toISOString(),
    ...datosApp(p),
    ...montosPedido(p),
  };
}

/**
 * Pedido disponible: sin datos personales del cliente hasta que se toma. alcanzaCapital: puede pagar los productos.
 * bloqueadoPorDeuda: es en efectivo y ya debe a Pedimo el máximo.
 */
function presentarDisponible(p, capitalCentavos, deuda) {
  return {
    id: p.id,
    estado: p.estado,
    dia: fechaISO(p.dia),
    restaurante: presentarNegocio(p.restaurante),
    clienteDireccion: p.clienteDireccion,
    distanciaKm: p.distanciaKm.toFixed(2),
    pagadoAnticipado: p.pagadoAnticipado,
    metodoPago: p.metodoPago,
    requiereEdad: p.requiereEdad,
    programadoPara: p.programadoPara?.toISOString() ?? null,
    listoEn: p.listoEn?.toISOString() ?? null,
    alcanzaCapital: capitalRequerido(p) <= capitalCentavos,
    bloqueadoPorDeuda: !puedeTomarPorDeuda(p, deuda),
    ...montosPedido(p),
  };
}

/** Cómo quedó el pedido después de un cambio. Si no es de este repartidor, solo id y estado. */
function versionServidor(pedido, repartidorId) {
  return pedido.repartidorId === repartidorId ? presentarPedido(pedido) : { id: pedido.id, estado: pedido.estado };
}

function formatoMonto(centavos) {
  return { centavos, pesos: centavos < 0 ? `-$${aPesos(-centavos)}` : `$${aPesos(centavos)}` };
}

function leerLote(cuerpo) {
  const cambios = cuerpo && cuerpo.cambios;
  if (!Array.isArray(cambios) || cambios.length === 0) throw new ErrorEntrada("Se espera { cambios: [...] } con al menos un cambio");
  if (cambios.length > MAX_CAMBIOS_POR_LOTE) throw new ErrorEntrada(`Máximo ${MAX_CAMBIOS_POR_LOTE} cambios por lote`);
  return cambios;
}

/** Valida un cambio del lote. Devuelve el mensaje de error o null. */
function errorDeCambio(c) {
  if (c === null || typeof c !== "object") return "Cambio inválido";
  if (typeof c.idCambio !== "string" || c.idCambio.trim() === "") return "Falta idCambio";
  if (!Number.isSafeInteger(c.pedidoId) || c.pedidoId <= 0) return "pedidoId debe ser un entero positivo";
  if (c.a === "ASIGNADO") return "Para tomar un pedido usa POST /api/repartidor/pedidos/:id/tomar";
  if (!ESTADOS_SINCRONIZABLES.includes(c.a)) return `Estado no permitido: ${c.a}`;
  if (c.motivo !== undefined && c.motivo !== null && typeof c.motivo !== "string") return "motivo debe ser texto";
  if (c.causa !== undefined && c.causa !== null && !CAUSAS_REPARTIDOR.includes(c.causa)) return `Causa no permitida: ${c.causa}`;
  if (c.claveEntrega !== undefined && c.claveEntrega !== null && typeof c.claveEntrega !== "string") return "claveEntrega debe ser texto";
  if (c.edadConfirmada !== undefined && c.edadConfirmada !== null && typeof c.edadConfirmada !== "boolean") return "edadConfirmada debe ser verdadero o falso";
  if (typeof c.horaTelefono !== "string" || Number.isNaN(new Date(c.horaTelefono).getTime())) return "horaTelefono debe ser una fecha ISO";
  return null;
}

/** { latitud, longitud, precision? } del teléfono. precision en metros, opcional. */
function leerUbicacion(cuerpo) {
  const { latitud, longitud, precision } = cuerpo ?? {};
  try {
    validarPunto({ latitud, longitud }, "La ubicación");
  } catch {
    throw new ErrorEntrada("La ubicación debe tener latitud y longitud válidas");
  }
  if (precision !== undefined && precision !== null && (!Number.isFinite(precision) || precision < 0)) {
    throw new ErrorEntrada("La precisión debe ser un número de metros");
  }
  const redondear = (g) => Math.round(g * 1e6) / 1e6;
  return { latitud: redondear(latitud), longitud: redondear(longitud), precision: precision == null ? null : Math.round(precision) };
}

function crearRutasRepartidor(prisma, { ahora, mensajes, soloApp, tiempoReal, ubicaciones, enviarAviso = null, avisarCuenta, pagos = null, reparto, google = null }) {
  const router = express.Router();
  /** Push al cliente de la app. Después de responder: nunca detiene la ruta. */
  const avisar = (pedido, momento) => avisarCliente(prisma, enviarAviso, pedido, momento, { ahora: ahora(), avisarCuenta });
  /** Un repartidor lo soltó: se ofrece a los demás, y el negocio y el cliente saben que se busca otro. */
  async function avisarSoltado(pedido, repartidorId) {
    avisar(pedido, "SOLTADO");
    const { nombre } = await prisma.restaurante.findUnique({ where: { id: pedido.restauranteId }, select: { nombre: true } });
    reparto.ofrecer({ pedido, negocio: nombre, ahora: ahora(), titulo: "Pedido sin repartidor", excepto: repartidorId });
    avisarCuenta(prisma, enviarAviso, { restauranteId: pedido.restauranteId }, { titulo: `El pedido ${pedido.id} busca otro repartidor`, texto: "El que lo tomó no pudo ir. Ya les avisamos a los demás", ...pedidoNegocio(pedido.id) }, { ahora: ahora() });
  }
  router.use(identificarRepartidor(prisma, { ahora }));
  registrarPerfil(router, prisma, { ahora });
  registrarRevisiones(router, prisma, { ahora });
  registrarSolicitudEliminacion(router, prisma, { ahora, google, recurso: "repartidores", leerDuenoId: (req) => req.repartidor.id });
  registrarClabe(router, prisma, { ahora });
  registrarGanancias(router, prisma, { ahora });
  registrarDepositos(router, prisma, { ahora, pagos });
  registrarInvitacion(router, prisma, { ahora });
  registrarAvisos(router, prisma);
  registrarDisponibilidad(router, prisma, { ahora, soloApp, alActivarse: () => reparto.asignar(ahora()) });
  registrarDemanda(router, prisma, { ahora });
  registrarSeguro(router, prisma, { ahora });
  registrarSoporte(router, prisma, { ahora, leerDueno: (req) => ({ repartidorId: req.repartidor.id }) });
  registrarChat(router, prisma, { ahora, tiempoReal, enviarAviso, avisarCuenta, autor: "REPARTIDOR", leerDueno: (req) => ({ repartidorId: req.repartidor.id }) });

  registrarEmergencia(router, prisma, { ahora, tiempoReal, ubicaciones });
  registrarEspera(router, prisma, {
    ahora,
    ubicaciones,
    alEsperar: (pedido) => {
      tiempoReal.avisarPedido(pedido);
      avisar(pedido, "ESPERANDO");
    },
  });

  router.get("/eventos", (req, res) => tiempoReal.conectar(res, [`repartidor:${req.repartidor.id}`, "disponibles"]));

  // Ubicación del teléfono desde que toma un pedido hasta que lo entrega. La ve el negocio mientras va por él (ASIGNADO)
  // y el cliente mientras se lo lleva (RECOGIDO): cada quien en su ruta.
  router.post("/ubicacion", async (req, res, next) => {
    try {
      const punto = leerUbicacion(req.body);
      const repartidorId = req.repartidor.id;
      const activos = await prisma.pedido.findMany({
        where: { repartidorId, estado: { in: ESTADOS_ACTIVOS } },
        select: { id: true, estado: true, clienteId: true, restauranteId: true, destinoLatitud: true, destinoLongitud: true },
      });
      if (activos.length === 0) {
        ubicaciones.borrar(repartidorId);
        return res.status(409).json({ ok: false, compartir: false, error: "No llevas ningún pedido" });
      }
      const llevando = activos.filter((p) => p.estado === "RECOGIDO");
      const guardada = ubicaciones.guardar(repartidorId, punto);
      if (guardada) tiempoReal.avisarUbicacion(llevando.map((p) => p.id), activos.filter((p) => p.estado === "ASIGNADO").map((p) => p.restauranteId));
      res.json({ ok: true, compartir: true });
      if (!guardada) return;
      for (const p of llevando) {
        if (!p.clienteId || p.destinoLatitud === null) continue;
        const { porLlegar } = estadoLlegada(punto, { latitud: Number(p.destinoLatitud), longitud: Number(p.destinoLongitud) });
        if (porLlegar && ubicaciones.marcarPorLlegar(repartidorId, p.id)) avisar(p, "POR_LLEGAR");
      }
    } catch (error) {
      next(error);
    }
  });

  // Pedidos asignados y activos del repartidor.
  router.get("/pedidos", async (req, res, next) => {
    try {
      const pedidos = await prisma.pedido.findMany({
        where: { repartidorId: req.repartidor.id, estado: { in: ESTADOS_ACTIVOS } },
        include: { ...INCLUIR_RESTAURANTE, ...contarSinLeer(req.repartidor.id) },
        orderBy: { id: "asc" },
      });
      res.json({ ok: true, pedidos: pedidos.map((p) => ({ ...presentarPedido(p), mensajesSinLeer: p._count.chat })), sincronizadoEn: new Date().toISOString() });
    } catch (error) {
      next(error);
    }
  });

  // Pedidos que nadie ha tomado. Los prioritarios van primero; entre iguales, el más antiguo.
  router.get("/pedidos/disponibles", exigirApp(soloApp), exigirPerfil, exigirDisponible(ahora), async (req, res, next) => {
    try {
      const pedidos = await prisma.pedido.findMany({
        where: POR_TOMAR,
        include: INCLUIR_RESTAURANTE,
        orderBy: { id: "asc" },
      });
      const { capitalCentavos } = await leerCapital(prisma, req.repartidor.id);
      const deuda = await leerDeuda(prisma, req.repartidor.id, ahora());
      const telefonos = await leerTelefonos(prisma, req.repartidor.id);
      const lista = pedidos.filter((p) => !esPropio(p, telefonos)).map((p) => presentarDisponible(p, capitalCentavos, deuda));
      const esPrioritario = (p) => p.cargoPrioridadCentavos > 0;
      res.json({ ok: true, pedidos: [...lista.filter(esPrioritario), ...lista.filter((p) => !esPrioritario(p))] });
    } catch (error) {
      next(error);
    }
  });

  // Las reglas están en src/tomarPedido.js.
  router.post("/pedidos/:id/tomar", exigirApp(soloApp), exigirPerfil, async (req, res, next) => {
    try {
      const pedidoId = leerId(req.params.id, "del pedido");
      const { pedido, status, error } = await prisma.$transaction((tx) =>
        tomarPedido(tx, { pedidoId, repartidorId: req.repartidor.id, ahora: ahora(), mensajes, include: INCLUIR_RESTAURANTE })
      );
      if (!pedido) return res.status(status).json({ ok: false, error });
      res.json({ ok: true, pedido: presentarPedido(pedido) });
      tiempoReal.avisarPedido(pedido, { disponibles: true });
      avisar(pedido, "ASIGNADO");
    } catch (error) {
      next(error);
    }
  });

  // "Voy por él": confirma uno que se le asignó en automático. Repetirlo no cambia nada.
  router.post("/pedidos/:id/confirmar", async (req, res) => {
    const id = leerId(req.params.id, "del pedido");
    const repartidorId = req.repartidor.id;
    const { pedido, confirmado } = await prisma.$transaction(async (tx) => {
      const { count } = await tx.pedido.updateMany({ where: { id, repartidorId, estado: "ASIGNADO", confirmarAntesDe: { not: null } }, data: { confirmarAntesDe: null } });
      const actual = await tx.pedido.findUnique({ where: { id }, include: INCLUIR_RESTAURANTE });
      if (count > 0) {
        await tx.auditoria.create({ data: { entidad: "Pedido", entidadId: String(id), accion: "CONFIRMADO POR REPARTIDOR", usuario: `repartidor:${repartidorId}` } });
        await encolarRepartidor(tx, actual, mensajes, ahora());
      }
      return { pedido: actual, confirmado: count > 0 };
    });
    if (pedido?.repartidorId !== repartidorId) throw new ErrorEntrada("El pedido ya no es tuyo: no lo confirmaste a tiempo", 409);
    res.json({ ok: true, pedido: presentarPedido(pedido) });
    if (!confirmado) return;
    tiempoReal.avisarPedido(pedido);
    avisar(pedido, "ASIGNADO");
  });

  // Lote de cambios de la cola sin conexión. Se aplican en orden, cada uno en su propia transacción.
  // Si falla la base a la mitad, responde 500: el cliente reenvía el lote completo (idCambio lo hace seguro).
  router.post("/sincronizar", async (req, res, next) => {
    try {
      const cambios = leerLote(req.body);
      const repartidorId = req.repartidor.id;
      const resultados = [];
      const soltados = [];
      const porReembolsar = new Set(); // Pagados con tarjeta que se cancelaron en este lote

      for (const c of cambios) {
        const idCambio = c && typeof c.idCambio === "string" ? c.idCambio : null;
        const error = errorDeCambio(c);
        if (error) {
          resultados.push({ idCambio, resultado: "ERROR", error });
          continue;
        }
        try {
          const r = await prisma.$transaction((tx) =>
            aplicarCambio(tx, {
              idCambio: c.idCambio,
              pedidoId: c.pedidoId,
              repartidorId,
              estadoNuevo: c.a,
              motivoCancelacion: c.motivo,
              causa: c.causa,
              claveEntrega: c.claveEntrega, // se compara en el servidor; nunca se devuelve
              edadConfirmada: c.edadConfirmada,
              creadoEnCliente: c.horaTelefono,
            }, ahora())
          );
          const soltado = !r.repetido && r.resultado === "APLICADO" && c.a === "PENDIENTE";
          if (soltado) soltados.push(r.pedido);
          // Una clave incorrecta se rechaza, pero cambia los intentos del pedido.
          if (!r.repetido && (r.resultado === "APLICADO" || r.razon === RAZON_CLAVE_INCORRECTA)) tiempoReal.avisarPedido(r.pedido, { disponibles: soltado });
          if (r.resultado === "APLICADO" && r.pedido.estado === "CANCELADO" && r.pedido.metodoPago === "TARJETA") porReembolsar.add(r.pedido.id);
          if (!r.repetido && r.resultado === "APLICADO") avisar(r.pedido, r.pedido.estado);
          resultados.push({
            idCambio,
            resultado: r.resultado,
            repetido: r.repetido,
            ...(r.razon ? { razon: r.razon } : {}),
            pedido: versionServidor(r.pedido, repartidorId), // si lo soltó, ya no ve los datos del cliente
          });
        } catch (e) {
          if (e instanceof ErrorCambioInvalido) resultados.push({ idCambio, resultado: "ERROR", error: e.message });
          else if (e instanceof ErrorPedidoNoEncontrado) resultados.push({ idCambio, resultado: "ERROR", error: "Pedido no encontrado" });
          else throw e;
        }
      }

      let quedoLibre = false;
      // Al terminar o soltar su último pedido, deja de verse en el mapa en ese momento.
      if (resultados.some((r) => r.resultado === "APLICADO" && r.pedido.estado !== "RECOGIDO")) {
        const activos = await prisma.pedido.count({ where: { repartidorId, estado: { in: ESTADOS_ACTIVOS } } });
        quedoLibre = activos === 0;
        if (quedoLibre) ubicaciones.borrar(repartidorId);
      }
      res.json({ ok: true, resultados });
      if (quedoLibre) reparto.asignar(ahora());
      for (const p of soltados) avisarSoltado(p, repartidorId).catch((e) => console.error(`Aviso del pedido ${p.id}: ${e.name}`));
      // Los que ya había recogido esperan a que el administrador los resuelva: reembolsarPedido() no los toca.
      // Después de responder, para no detener la cola del teléfono. Si falla, lo repite reintentarReembolsos().
      if (pagos) for (const id of porReembolsar) await pagos.reembolsarPedido(id);
    } catch (error) {
      next(error);
    }
  });

  // Lo que Pedimo le debe o le falta entregar, sus pagos y los pedidos con tarjeta que no se entregaron.
  router.get("/cuenta", async (req, res) => {
    const { cuenta, pagos: pagosRecibidos, bonos, cancelaciones, reembolsos, corte } = await leerCuenta(prisma, req.repartidor.id, ahora());
    const { pendienteCentavos, porPagarCentavos } = cuenta;
    const topeCentavos = await leerTopeDeuda(prisma, req.repartidor.id, ahora());
    const limite = { topeCentavos, ...revisarDeuda({ pendienteCentavos, topeCentavos }) };
    res.json({ ok: true, pendienteCentavos, porPagarCentavos, limite, corte, pagos: pagosRecibidos, bonos, cancelaciones, reembolsos });
  });

  // Cierre del día: solo pedidos ENTREGADOS del repartidor en ese día.
  router.get("/cierre", async (req, res, next) => {
    try {
      const dia = leerDia(req.query.dia);
      const pedidos = await prisma.pedido.findMany({
        where: { repartidorId: req.repartidor.id, estado: "ENTREGADO", dia },
        orderBy: { id: "asc" },
      });
      const cierre = calcularCierreDia(
        pedidos.map((p) => {
          const m = montosPedido(p);
          return {
            id: p.id,
            tarifaClienteCentavos: m.tarifaClienteCentavos,
            comisionEnvioCentavos: m.comisionEnvioCentavos,
            pagoRepartidorCentavos: m.pagoRepartidorCentavos,
            cuotaServicioCentavos: m.cuotaServicioCentavos,
            propinaCentavos: m.propinaCentavos,
            cargoPrioridadCentavos: m.cargoPrioridadCentavos,
            descuentoCuponCentavos: m.descuentoCuponCentavos,
            saldoUsadoCentavos: m.saldoUsadoCentavos,
            totalCobradoCentavos: m.totalCobrarCentavos,
            pagadoConTarjeta: p.metodoPago === "TARJETA",
          };
        })
      );
      res.json({
        ok: true,
        dia: fechaISO(dia),
        pedidosEntregados: pedidos.length,
        efectivoAEntregar: formatoMonto(cierre.efectivoAEntregarCentavos),
        ganancias: formatoMonto(cierre.gananciasCentavos),
        propinas: formatoMonto(pedidos.reduce((total, p) => total + aCentavos(p.propina), 0)), // ya incluidas en ganancias
        prioridad: formatoMonto(pedidos.reduce((total, p) => total + aCentavos(p.cargoPrioridad), 0)), // también
        // Lo que cobró de menos y Pedimo le abona: ya está restado de efectivoAEntregar.
        cupones: formatoMonto(pedidos.reduce((total, p) => total + (p.metodoPago === "EFECTIVO" ? aCentavos(p.descuentoCupon) : 0), 0)),
        saldos: formatoMonto(pedidos.reduce((total, p) => total + (p.metodoPago === "EFECTIVO" ? aCentavos(p.saldoUsado) : 0), 0)), // igual
        totalCobrado: formatoMonto(cierre.totalCobradoCentavos),
      });
    } catch (error) {
      next(error);
    }
  });

  // Errores de entrada: 400/404 con mensaje en español. El resto lo maneja la app (500 sin detalles).
  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasRepartidor, MAX_PEDIDOS_ACTIVOS };
