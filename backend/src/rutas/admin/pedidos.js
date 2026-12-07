// Pedidos del día, desbloqueo de la clave de entrega y su consulta.
// La clave solo se lee de la base al consultarla con un motivo, y queda en Auditoría.

const { ErrorEntrada, fechaISO, leerDia, leerId, leerTexto } = require("../../entrada");
const { ESTADOS_EN_CURSO } = require("../../claveEntrega");
const { INCLUIR_MENSAJE, leerEstadoMensaje } = require("../../mensajes/reenvio");
const { aCentavos } = require("../../calculos/dinero");
const { auditar } = require("./comun");

const ESTADOS = ["PENDIENTE", "ASIGNADO", "RECOGIDO", "ENTREGADO", "CANCELADO", "DEVUELTO"];

const CAMPOS = {
  id: true,
  dia: true,
  estado: true,
  clienteNombre: true,
  clienteTelefono: true,
  clienteDireccion: true,
  distanciaKm: true,
  montoComida: true,
  tarifaCliente: true,
  pagoRepartidor: true,
  comisionEnvio: true,
  comisionRestaurante: true,
  pagadoAnticipado: true,
  intentosClave: true,
  claveBloqueada: true,
  motivoCancelacion: true,
  creadoEn: true,
  restaurante: { select: { id: true, nombre: true } },
  repartidor: { select: { id: true, nombre: true } },
  ...INCLUIR_MENSAJE,
};

function presentarPedido(p) {
  const montoComidaCentavos = aCentavos(p.montoComida);
  const tarifaClienteCentavos = aCentavos(p.tarifaCliente);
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
    montoComidaCentavos,
    tarifaClienteCentavos,
    totalClienteCentavos: montoComidaCentavos + tarifaClienteCentavos,
    pagoRepartidorCentavos: aCentavos(p.pagoRepartidor),
    comisionEnvioCentavos: aCentavos(p.comisionEnvio),
    comisionRestauranteCentavos: aCentavos(p.comisionRestaurante),
    pagadoAnticipado: p.pagadoAnticipado,
    intentosClave: p.intentosClave,
    claveBloqueada: p.claveBloqueada,
    mensaje: leerEstadoMensaje(p),
    motivoCancelacion: p.motivoCancelacion,
    creadoEn: p.creadoEn.toISOString(),
  };
}

function registrarPedidos(router, prisma) {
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
      if (anterior.estado !== "RECOGIDO") {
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
