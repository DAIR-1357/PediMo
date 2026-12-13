// Límites y tiempos fijos que usan varias partes.

const MAX_PEDIDOS_ACTIVOS = 2;
const ESTADOS_ACTIVOS = ["ASIGNADO", "RECOGIDO"];

/** Estimado fijo del negocio a la puerta del cliente. */
const MINUTOS_TRASLADO = 15;

/** Ya se avisó que nadie lo toma, y sigue así. */
const sinRepartidor = (pedido) => pedido.estado === "PENDIENTE" && pedido.avisoRepartidorEn != null;

module.exports = { sinRepartidor, MINUTOS_TRASLADO, ESTADOS_ACTIVOS, MAX_PEDIDOS_ACTIVOS };
