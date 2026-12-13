// El chat de un pedido, solo si alguien lo reportó a soporte. Cada consulta queda en Auditoría.

const { presentarMensaje } = require("../../chat");
const { ErrorEntrada, leerId } = require("../../entrada");
const { auditar } = require("./comun");

function registrarChatAdmin(router, prisma) {
  router.get("/pedidos/:id/chat", async (req, res) => {
    const id = leerId(req.params.id, "del pedido");
    const pedido = await prisma.pedido.findUnique({ where: { id }, select: { _count: { select: { reportes: true } } } });
    if (!pedido) throw new ErrorEntrada("Pedido no encontrado", 404);
    if (pedido._count.reportes === 0) throw new ErrorEntrada("Solo se puede ver el chat de un pedido con un reporte", 403);
    const mensajes = await prisma.mensajeChat.findMany({
      where: { pedidoId: id },
      include: { repartidor: { select: { nombre: true } } },
      orderBy: { id: "asc" },
    });
    await auditar(prisma, { entidad: "Pedido", entidadId: id, accion: "CHAT CONSULTADO", valorNuevo: { mensajes: mensajes.length } });
    // Con el nombre: pudo haber más de un repartidor.
    res.json({ ok: true, mensajes: mensajes.map((m) => ({ ...presentarMensaje(m), repartidor: m.repartidor.nombre })) });
  });
}

module.exports = { registrarChatAdmin };
