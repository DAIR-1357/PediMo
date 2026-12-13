// Pedidos que un repartidor puede llevar a la vez.

const MAX_PEDIDOS_ACTIVOS = 2;
const ESTADOS_ACTIVOS = ["ASIGNADO", "RECOGIDO"];

/** Ya se avisó que nadie lo toma, y sigue así. */
const sinRepartidor = (pedido) => pedido.estado === "PENDIENTE" && pedido.avisoRepartidorEn != null;

module.exports = { sinRepartidor, ESTADOS_ACTIVOS, MAX_PEDIDOS_ACTIVOS };
