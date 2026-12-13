// Pedidos de la app del cliente vistos por el negocio: aceptar (con tiempo de preparación) o rechazar.
// Al aceptar, el pedido pasa a PENDIENTE y desde ahí es igual a uno registrado por el negocio.

const { ErrorEntrada, leerId, leerTexto } = require("../entrada");
const { avisarPedidoNuevo } = require("../avisos/pedidoNuevo");

const MINUTOS_PERMITIDOS = [5, 10, 15, 20, 30, 45, 60];

/**
 * Pasa un pedido POR_CONFIRMAR a RECHAZADO. La usan el negocio y el vencimiento automático (src/limpieza.js).
 * @returns el pedido rechazado, o null si ya no estaba POR_CONFIRMAR
 */
async function rechazarPedidoApp(tx, { pedidoId, restauranteId, motivo, usuario }) {
  const where = { id: pedidoId, estado: "POR_CONFIRMAR", ...(restauranteId ? { restauranteId } : {}) };
  const { count } = await tx.pedido.updateMany({ where, data: { estado: "RECHAZADO", motivoRechazo: motivo } });
  if (count === 0) return null;
  await tx.auditoria.create({
    data: { entidad: "Pedido", entidadId: String(pedidoId), accion: "RECHAZADO", valorNuevo: { motivo }, usuario },
  });
  return tx.pedido.findUnique({ where: { id: pedidoId } });
}

/** El router ya debe tener identificarRestaurante. */
function registrarPedidosApp(router, prisma, { ahora, tiempoReal, enviarAviso, pagos, avisarCuenta, presentar, incluir }) {
  const avisarCliente = (pedido, texto) =>
    avisarCuenta(prisma, enviarAviso, { clienteId: pedido.clienteId }, { titulo: `Tu pedido de ${pedido.restaurante?.nombre ?? "Pedimo"}`, texto }, { ahora: ahora() });

  router.post("/pedidos/:id/aceptar", async (req, res) => {
    const pedidoId = leerId(req.params.id, "del pedido");
    const minutos = req.body?.minutos;
    if (!MINUTOS_PERMITIDOS.includes(minutos)) throw new ErrorEntrada(`minutos debe ser uno de ${MINUTOS_PERMITIDOS.join(", ")}`);
    const restauranteId = req.restaurante.id;
    const instante = ahora();
    const pedido = await prisma.$transaction(async (tx) => {
      const { count } = await tx.pedido.updateMany({
        where: { id: pedidoId, restauranteId, estado: "POR_CONFIRMAR" },
        data: { estado: "PENDIENTE", aceptadoEn: instante, listoEstimado: new Date(instante.getTime() + minutos * 60_000) },
      });
      if (count === 0) {
        const existe = await tx.pedido.findFirst({ where: { id: pedidoId, restauranteId }, select: { estado: true } });
        if (!existe) throw new ErrorEntrada("Pedido no encontrado", 404);
        throw new ErrorEntrada("Este pedido ya no está por aceptar", 409);
      }
      await tx.auditoria.create({
        data: { entidad: "Pedido", entidadId: String(pedidoId), accion: "ACEPTADO", valorNuevo: { minutos }, usuario: `restaurante:${restauranteId}` },
      });
      return tx.pedido.findUnique({ where: { id: pedidoId }, include: { ...incluir, restaurante: { select: { nombre: true } } } });
    });
    res.json({ ok: true, pedido: presentar(pedido) });
    tiempoReal.avisarPedido(pedido, { disponibles: true });
    if (enviarAviso) avisarPedidoNuevo(prisma, enviarAviso, { pedido, negocio: req.restaurante.nombre, ahora: instante });
    avisarCliente(pedido, `El negocio aceptó tu pedido. Estará listo en unos ${minutos} minutos`);
  });

  router.post("/pedidos/:id/rechazar", async (req, res) => {
    const pedidoId = leerId(req.params.id, "del pedido");
    const motivo = leerTexto(req.body?.motivo, "el motivo", 200);
    const restauranteId = req.restaurante.id;
    const pedido = await prisma.$transaction(async (tx) => {
      const rechazado = await rechazarPedidoApp(tx, { pedidoId, restauranteId, motivo, usuario: `restaurante:${restauranteId}` });
      if (!rechazado) {
        const existe = await tx.pedido.findFirst({ where: { id: pedidoId, restauranteId }, select: { id: true } });
        throw existe ? new ErrorEntrada("Este pedido ya no está por aceptar", 409) : new ErrorEntrada("Pedido no encontrado", 404);
      }
      return tx.pedido.findUnique({ where: { id: pedidoId }, include: { ...incluir, restaurante: { select: { nombre: true } } } });
    });
    if (pagos && pedido.metodoPago === "TARJETA") await pagos.reembolsarPedido(pedido.id);
    res.json({ ok: true, pedido: presentar(pedido) });
    tiempoReal.avisarPedido(pedido);
    avisarCliente(pedido, `El negocio no pudo aceptar tu pedido: ${motivo}`);
  });
}

module.exports = { registrarPedidosApp, rechazarPedidoApp, MINUTOS_PERMITIDOS };
