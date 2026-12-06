// Cambios de estado que hace el restaurante. Los del repartidor están en sincronizacion.js.

const ESTADOS_CANCELABLES = Object.freeze(["PENDIENTE", "ASIGNADO"]);

class ErrorEstadoPedido extends Error {
  constructor(estado) {
    super(`No se puede cancelar un pedido en estado ${estado}`);
    this.name = "ErrorEstadoPedido";
  }
}

/** Copia serializable para Auditoría, sin la clave de entrega. */
function aJson(pedido) {
  return JSON.parse(JSON.stringify({ ...pedido, claveEntrega: undefined }));
}

/**
 * Cancela un pedido propio. Debe llamarse dentro de prisma.$transaction.
 * @returns el pedido cancelado, o null si no existe o es de otro restaurante
 * @throws {ErrorEstadoPedido} si el estado actual no permite cancelar
 */
async function cancelarPedido(tx, { pedidoId, restauranteId, motivo }) {
  // Bloquea la fila: si el repartidor la toma o la recoge a la vez, se valida contra el estado que haya quedado.
  const filas = await tx.$queryRaw`
    SELECT id FROM pedidos WHERE id = ${pedidoId} AND "restauranteId" = ${restauranteId} FOR UPDATE`;
  if (filas.length === 0) return null;

  const anterior = await tx.pedido.findUnique({ where: { id: pedidoId } });
  if (!ESTADOS_CANCELABLES.includes(anterior.estado)) throw new ErrorEstadoPedido(anterior.estado);

  const pedido = await tx.pedido.update({
    where: { id: pedidoId },
    data: { estado: "CANCELADO", motivoCancelacion: motivo },
  });
  await tx.auditoria.create({
    data: {
      entidad: "Pedido",
      entidadId: String(pedidoId),
      accion: `CAMBIO_ESTADO ${anterior.estado} → CANCELADO`,
      valorAnterior: aJson(anterior),
      valorNuevo: aJson(pedido),
      usuario: `restaurante:${restauranteId}`,
    },
  });
  return pedido;
}

module.exports = { cancelarPedido, ErrorEstadoPedido };
