// Cambios de estado que hace el restaurante. Los del repartidor están en sincronizacion.js.

const { sinSecretos } = require("./claveEntrega");
const { regresarExistencias } = require("./existencias");

const ESTADOS_CANCELABLES = Object.freeze(["PENDIENTE", "ASIGNADO"]);

class ErrorEstadoPedido extends Error {
  constructor(estado) {
    super(`No se puede cancelar un pedido en estado ${estado}`);
    this.name = "ErrorEstadoPedido";
  }
}

/**
 * Cancela un pedido propio. Debe llamarse dentro de prisma.$transaction.
 * @returns el pedido cancelado, o null si no existe o es de otro restaurante
 * @throws {ErrorEstadoPedido} si el estado actual no permite cancelar
 */
async function cancelarPedido(tx, { pedidoId, restauranteId, motivo, usuario = `restaurante:${restauranteId}` }) {
  // Bloquea la fila: si el repartidor la toma o la recoge a la vez, se valida contra el estado que haya quedado.
  const filas = await tx.$queryRaw`
    SELECT id FROM pedidos WHERE id = ${pedidoId} AND "restauranteId" = ${restauranteId} FOR UPDATE`;
  if (filas.length === 0) return null;

  const anterior = await tx.pedido.findUnique({ where: { id: pedidoId } });
  if (!ESTADOS_CANCELABLES.includes(anterior.estado)) throw new ErrorEstadoPedido(anterior.estado);

  const pedido = await tx.pedido.update({
    where: { id: pedidoId },
    data: { estado: "CANCELADO", motivoCancelacion: motivo, confirmarAntesDe: null },
  });
  await regresarExistencias(tx, pedidoId);
  await tx.auditoria.create({
    data: {
      entidad: "Pedido",
      entidadId: String(pedidoId),
      accion: `CAMBIO_ESTADO ${anterior.estado} → CANCELADO`,
      valorAnterior: sinSecretos(anterior),
      valorNuevo: sinSecretos(pedido),
      usuario,
    },
  });
  return pedido;
}

module.exports = { cancelarPedido, ErrorEstadoPedido };
