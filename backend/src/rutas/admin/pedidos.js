// Pedidos del día, desbloqueo de la clave de entrega y su consulta.
// La clave solo se lee de la base al consultarla con un motivo, y queda en Auditoría.

const { ErrorEntrada, fechaISO, leerDia, leerId, leerTexto } = require("../../entrada");
const { ESTADOS_EN_CURSO } = require("../../claveEntrega");
const { INCLUIR_MENSAJE, leerEstadoMensaje } = require("../../mensajes/reenvio");
const { aCentavos } = require("../../calculos/dinero");
const { montosPedido } = require("../../calculos/montosPedido");
const { debeReembolsarse, ESTADOS_SIN_COBRO } = require("../../pagos");
const { CAUSAS, causasPosibles, repartirCancelacion } = require("../../calculos/cancelacion");
const { cargoDe, desistio, montosCobrados } = require("../../desistir");
const { sinRepartidor } = require("../../limites");
const { estaApartado } = require("../../programados");
const { esRecoger } = require("../../recoger");
const { avisarCliente } = require("../../avisos/avisarCliente");
const { CUENTA_REPARTIDOR, pedidoCliente, pedidoNegocio, pedidoRepartidor } = require("../../avisos/destinos");
const { ACCIONES, destrabar } = require("../../destrabar");
const { auditar, bloquearRepartidor } = require("./comun");

const ESTADOS = ["PAGO_PENDIENTE", "POR_CONFIRMAR", "RECHAZADO", "PENDIENTE", "ASIGNADO", "RECOGIDO", "ENTREGADO", "CANCELADO", "DEVUELTO"];

const CAMPOS = {
  id: true,
  dia: true,
  estado: true,
  repartidorId: true,
  clienteNombre: true,
  clienteTelefono: true,
  clienteDireccion: true,
  distanciaKm: true,
  montoComida: true,
  tarifaCliente: true,
  pagoRepartidor: true,
  comisionEnvio: true,
  cuotaServicio: true,
  propina: true,
  cargoPrioridad: true,
  descuentoCupon: true,
  saldoUsado: true,
  compensacion: true,
  comisionRestaurante: true,
  pagadoAnticipado: true,
  metodoPago: true,
  pago: { select: { estado: true, montoDevuelto: true, quitado: true, quitadoDevueltoEn: true } },
  quitados: true,
  porResolver: true,
  causaCancelacion: true,
  porcentajeCancelacion: true,
  impago: true,
  ausente: true,
  requiereEdad: true,
  edadRevisadaEn: true,
  menor: true,
  motivoRechazo: true,
  avisoRepartidorEn: true,
  atoradoEn: true,
  asignadoEn: true,
  recogidoEn: true,
  programadoPara: true,
  ofrecidoEn: true,
  tipoEntrega: true,
  listoEn: true,
  receptorNombre: true,
  receptorTelefono: true,
  intentosClave: true,
  claveBloqueada: true,
  motivoCancelacion: true,
  creadoEn: true,
  restaurante: { select: { id: true, nombre: true } },
  repartidor: { select: { id: true, nombre: true, telefono: true } },
  ...INCLUIR_MENSAJE,
};

const presentarCargo = ({ cargoCentavos, devolucionCentavos, aSaldoCentavos }) => ({ cargoCentavos, devolucionCentavos, aSaldoCentavos });

function presentarPedido(p) {
  const montos = montosPedido(p);
  return {
    id: p.id,
    dia: fechaISO(p.dia),
    estado: p.estado,
    restaurante: p.restaurante,
    repartidor: p.repartidor,
    clienteNombre: p.clienteNombre,
    clienteTelefono: p.clienteTelefono,
    clienteDireccion: p.clienteDireccion,
    distanciaKm: p.distanciaKm.toFixed(2),
    montoComidaCentavos: montos.montoComidaCentavos,
    tarifaClienteCentavos: montos.tarifaClienteCentavos,
    cuotaServicioCentavos: montos.cuotaServicioCentavos,
    propinaCentavos: montos.propinaCentavos,
    cargoPrioridadCentavos: montos.cargoPrioridadCentavos,
    descuentoCuponCentavos: montos.descuentoCuponCentavos,
    totalClienteCentavos: montos.totalClienteCentavos,
    saldoUsadoCentavos: montos.saldoUsadoCentavos, // parte del total
    compensacionCentavos: aCentavos(p.compensacion), // lo que Pedimo le abona al negocio porque nadie lo tomó
    pagoRepartidorCentavos: montos.pagoRepartidorCentavos,
    comisionEnvioCentavos: montos.comisionEnvioCentavos,
    comisionRestauranteCentavos: aCentavos(p.comisionRestaurante),
    pagadoAnticipado: p.pagadoAnticipado,
    metodoPago: p.metodoPago,
    estadoPago: p.pago?.estado ?? null, // solo con tarjeta
    // Ya se cobró y todavía no se puede devolver. El servidor lo reintenta (src/vencimientos.js).
    reembolsoPendiente: p.pago?.estado === "APROBADO" && debeReembolsarse(p, p.pago),
    // Lo que el negocio quitó por agotado: los montos ya son sin eso.
    quitados: p.quitados && { ...p.quitados, devolucionPendiente: p.quitados.aTarjetaCentavos > 0 && p.pago?.quitadoDevueltoEn === null },
    porResolver: p.porResolver,
    causaCancelacion: p.causaCancelacion,
    // El cliente lo canceló ya aceptado: cuánto pagó y cuánto se le devuelve.
    cargo: desistio(p) ? presentarCargo(cargoDe(p)) : null,
    // Qué pasaría con el dinero según la causa que elija.
    ...(p.porResolver
      ? { opciones: causasPosibles(p).map((causa) => ({ causa, ...repartirCancelacion({ causa, ...montosCobrados(p) }) })) }
      : {}),
    intentosClave: p.intentosClave,
    claveBloqueada: p.claveBloqueada,
    mensaje: leerEstadoMensaje(p),
    motivoCancelacion: p.motivoCancelacion,
    impago: p.impago,
    ausente: p.ausente, // se le esperó y no salió
    requiereEdad: p.requiereEdad, // lleva alcohol
    edadRevisadaEn: p.edadRevisadaEn?.toISOString() ?? null,
    menor: p.menor, // quien lo recibía es menor de edad o no se identificó
    motivoRechazo: p.motivoRechazo,
    sinRepartidor: sinRepartidor(p),
    atorado: p.atoradoEn !== null && ["ASIGNADO", "RECOGIDO"].includes(p.estado), // un repartidor lo lleva y no avanza
    asignadoEn: p.asignadoEn?.toISOString() ?? null,
    recogidoEn: p.recogidoEn?.toISOString() ?? null,
    programadoPara: p.programadoPara?.toISOString() ?? null,
    apartado: estaApartado(p),
    tipoEntrega: p.tipoEntrega,
    listoEn: p.listoEn?.toISOString() ?? null,
    receptor: p.receptorNombre === null ? null : { nombre: p.receptorNombre, telefono: p.receptorTelefono },
    creadoEn: p.creadoEn.toISOString(),
  };
}

/** Avisos a la pantalla bloqueada: sin montos. */
const AVISO_DEVOLUCION = { titulo: "Revisamos tu pedido cancelado", texto: "Abre la app para ver qué pasa con tu pago" };
const AVISO_NEGOCIO = { titulo: "Revisamos un pedido que nadie recogió", texto: "Abre la app para ver si se te paga" };
const AVISO_CUENTA = { titulo: "Revisamos un pedido que cancelaste", texto: "Abre tu cierre para ver cómo quedó tu cuenta", ...CUENTA_REPARTIDOR };

function registrarPedidos(router, prisma, { ahora, reparto, tiempoReal, pagos = null, enviarAviso = null, avisarCuenta }) {
  // De cualquier día: los que esperan una decisión, los que nadie toma, los que un repartidor lleva y no avanzan, y los pagos que no se han podido devolver.
  router.get("/pedidos/pendientes", async (req, res) => {
    const pedidos = await prisma.pedido.findMany({
      where: { OR: [{ porResolver: true }, { estado: "PENDIENTE", avisoRepartidorEn: { not: null } }, { estado: { in: ["ASIGNADO", "RECOGIDO"] }, atoradoEn: { not: null } }, { estado: { in: ESTADOS_SIN_COBRO }, pago: { estado: "APROBADO" } }] },
      select: CAMPOS,
      orderBy: { id: "asc" },
    });
    res.json({ ok: true, pedidos: pedidos.map(presentarPedido).filter((p) => p.porResolver || p.sinRepartidor || p.atorado || p.reembolsoPendiente) });
  });

  // Regresa a la lista, cancela o da por entregado uno que un repartidor lleva. También antes de que se marque atorado: pudo tener un accidente.
  router.post("/pedidos/:id/destrabar", async (req, res) => {
    const id = leerId(req.params.id, "del pedido");
    const accion = req.body?.accion;
    if (typeof accion !== "string" || !Object.hasOwn(ACCIONES, accion)) throw new ErrorEntrada(`accion debe ser ${Object.keys(ACCIONES).join(", ")}`);
    const motivo = leerTexto(req.body.motivo, "qué pasó", 300);
    const momento = ahora();
    const { pedido, repartidorId } = await prisma.$transaction((tx) => destrabar(tx, { pedidoId: id, accion, motivo, ahora: momento }));
    // Si ya lo había recogido queda por resolver, y aquí no se devuelve nada.
    if (accion === "CANCELAR" && pagos && pedido.metodoPago === "TARJETA") await pagos.reembolsarPedido(id);
    const final = await prisma.pedido.findUnique({ where: { id }, select: CAMPOS });
    res.json({ ok: true, pedido: presentarPedido(final) });

    tiempoReal.avisarPedido({ ...pedido, repartidorId }, { disponibles: accion === "SOLTAR" });
    avisarCliente(prisma, enviarAviso, pedido, accion === "SOLTAR" ? "SOLTADO" : pedido.estado, { ahora: momento, avisarCuenta });
    const TEXTOS = { SOLTAR: "Ya no es tuyo: se lo ofrecimos a otro repartidor", CANCELAR: "Se canceló. Comunícate con Pedimo", ENTREGAR: "Pedimo lo marcó como entregado" };
    avisarCuenta(prisma, enviarAviso, { repartidorId }, { titulo: `Cambió tu pedido ${id}`, texto: TEXTOS[accion], ...pedidoRepartidor(id) }, { ahora: momento });
    if (accion !== "ENTREGAR") {
      const aviso = accion === "SOLTAR" ? { titulo: `El pedido ${id} busca otro repartidor`, texto: "El que lo tomó no pudo ir. Ya les avisamos a los demás" } : { titulo: `Se canceló el pedido ${id}`, texto: "Abre la app para ver el motivo" };
      avisarCuenta(prisma, enviarAviso, { restauranteId: pedido.restauranteId }, { ...aviso, ...pedidoNegocio(id) }, { ahora: momento });
    }
    if (accion === "SOLTAR") reparto.ofrecer({ pedido, negocio: final.restaurante.nombre, ahora: momento, titulo: "Pedido sin repartidor", excepto: repartidorId });
    else reparto.asignar(momento); // quedó libre para otro
  });

  // Por qué no se entregó un pedido con tarjeta ya recogido, o por qué nadie pasó por él al negocio. De la causa depende a quién se le cobra, y no se puede cambiar.
  router.post("/pedidos/:id/resolver", async (req, res) => {
    const id = leerId(req.params.id, "del pedido");
    const causa = req.body?.causa;
    if (!CAUSAS.includes(causa)) throw new ErrorEntrada(`causa debe ser ${CAUSAS.join(", ")}`);
    const motivo = leerTexto(req.body?.motivo, "qué pasó", 300);

    const previo = await prisma.pedido.findUnique({ where: { id }, select: { repartidorId: true } });
    if (!previo) throw new ErrorEntrada("Pedido no encontrado", 404);

    const { repetido, pedido, clienteId } = await prisma.$transaction(async (tx) => {
      // Primero el repartidor, como al tomar un pedido: cambia su cuenta y no debe cruzarse con un pago.
      if (previo.repartidorId !== null) await bloquearRepartidor(tx, previo.repartidorId);
      await tx.$queryRaw`SELECT id FROM pedidos WHERE id = ${id} FOR UPDATE`;
      const anterior = await tx.pedido.findUnique({ where: { id }, select: { ...CAMPOS, clienteId: true, corteId: true } });
      if (anterior.causaCancelacion === causa) return { repetido: true, pedido: anterior, clienteId: anterior.clienteId };
      if (anterior.causaCancelacion !== null) throw new ErrorEntrada("Este pedido ya se resolvió con otra causa", 409);
      if (!anterior.porResolver) throw new ErrorEntrada("Este pedido no está por resolver", 409);
      if (!causasPosibles(anterior).includes(causa)) {
        throw new ErrorEntrada(esRecoger(anterior) ? "Este pedido lo recogía el cliente: no hubo repartidor" : "A domicilio, si falló el negocio, cóbrale el reembolso al resolver el reporte del cliente", 409);
      }
      // Los cortes hechos no se recalculan.
      if (causa === "NEGOCIO" && anterior.corteId !== null) throw new ErrorEntrada("Este pedido ya se le pagó al negocio en un corte: elige otra causa", 409);
      const actual = await tx.pedido.update({ where: { id }, data: { porResolver: false, causaCancelacion: causa }, select: CAMPOS });
      await auditar(tx, {
        entidad: "Pedido",
        entidadId: id,
        accion: "CANCELACION_RESUELTA",
        valorAnterior: { porResolver: true },
        valorNuevo: { causa, motivo, ...repartirCancelacion({ causa, ...montosCobrados(actual) }) },
      });
      return { repetido: false, pedido: actual, clienteId: anterior.clienteId };
    });
    // No hace nada si no toca devolver. Si falla, se reintenta y queda a la vista como pendiente.
    if (pagos) await pagos.reembolsarPedido(id);
    const final = await prisma.pedido.findUnique({ where: { id }, select: CAMPOS });
    res.json({ ok: true, repetido, pedido: presentarPedido(final) });
    if (repetido) return;
    tiempoReal.avisarPedido({ id, restauranteId: pedido.restaurante.id, repartidorId: pedido.repartidor?.id });
    avisarCuenta(prisma, enviarAviso, { clienteId }, { ...AVISO_DEVOLUCION, ...pedidoCliente(id) }, { ahora: ahora() });
    if (previo.repartidorId !== null) avisarCuenta(prisma, enviarAviso, { repartidorId: previo.repartidorId }, AVISO_CUENTA, { ahora: ahora() });
    if (esRecoger(pedido)) avisarCuenta(prisma, enviarAviso, { restauranteId: pedido.restaurante.id }, { ...AVISO_NEGOCIO, ...pedidoNegocio(id) }, { ahora: ahora(), soloDueno: true });
  });

  router.get("/pedidos", async (req, res) => {
    const dia = leerDia(req.query.dia);
    const pedidos = await prisma.pedido.findMany({ where: { dia }, select: CAMPOS, orderBy: { id: "asc" } });
    const porEstado = Object.fromEntries(ESTADOS.map((e) => [e, pedidos.filter((p) => p.estado === e).length]));
    res.json({ ok: true, dia: fechaISO(dia), porEstado, pedidos: pedidos.map(presentarPedido) });
  });

  // Devuelve los 3 intentos. La clave no cambia: el cliente conserva la que ya tiene.
  router.post("/pedidos/:id/desbloquear", async (req, res) => {
    const id = leerId(req.params.id, "del pedido");
    const pedido = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM pedidos WHERE id = ${id} FOR UPDATE`; // misma fila que bloquea la sincronización
      const anterior = await tx.pedido.findUnique({ where: { id }, select: CAMPOS });
      if (!anterior) throw new ErrorEntrada("Pedido no encontrado", 404);
      if (!anterior.claveBloqueada) throw new ErrorEntrada("La clave de este pedido no está bloqueada", 409);
      if (anterior.estado !== (esRecoger(anterior) ? "PENDIENTE" : "RECOGIDO")) {
        throw new ErrorEntrada(`No se puede desbloquear un pedido en estado ${anterior.estado}`, 409);
      }
      const datos = { intentosClave: 0, claveBloqueada: false };
      const actual = await tx.pedido.update({ where: { id }, data: datos, select: CAMPOS });
      await auditar(tx, {
        entidad: "Pedido",
        entidadId: id,
        accion: "CLAVE_DESBLOQUEADA",
        valorAnterior: { intentosClave: anterior.intentosClave, claveBloqueada: true },
        valorNuevo: datos,
      });
      return actual;
    });
    res.json({ ok: true, pedido: presentarPedido(pedido) });
    tiempoReal.avisarPedido({ id, restauranteId: pedido.restaurante.id, repartidorId: pedido.repartidor?.id });
  });

  // Último recurso si al cliente no le llega el mensaje: el administrador lo llama y se la dicta.
  router.post("/pedidos/:id/clave", async (req, res) => {
    const id = leerId(req.params.id, "del pedido");
    const motivo = leerTexto(req.body?.motivo, "el motivo", 300);
    const claveEntrega = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM pedidos WHERE id = ${id} FOR UPDATE`; // corregir el teléfono la cambia
      const pedido = await tx.pedido.findUnique({ where: { id }, select: { estado: true, claveEntrega: true } });
      if (!pedido) throw new ErrorEntrada("Pedido no encontrado", 404);
      if (!ESTADOS_EN_CURSO.includes(pedido.estado)) throw new ErrorEntrada("El pedido ya terminó", 409);
      await auditar(tx, { entidad: "Pedido", entidadId: id, accion: "CLAVE_CONSULTADA", valorNuevo: { motivo } });
      return pedido.claveEntrega;
    });
    res.set("Cache-Control", "no-store");
    res.json({ ok: true, claveEntrega });
  });
}

module.exports = { registrarPedidos };
