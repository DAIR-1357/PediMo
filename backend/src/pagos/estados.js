// Cuándo un pedido se cobra. Aparte de index.js para usarlo sin el procesador.

/** Un pedido en estos estados no se cobra: si se pagó con tarjeta, se devuelve. */
const ESTADOS_SIN_COBRO = ["CANCELADO", "RECHAZADO"];
/** Salvo si se canceló ya recogido y falta resolverlo, o si fue por causa del cliente (calculos/cancelacion.js). */
const pagoRetenido = (pedido) => pedido.porResolver || pedido.causaCancelacion === "CLIENTE";

module.exports = { ESTADOS_SIN_COBRO, pagoRetenido };
