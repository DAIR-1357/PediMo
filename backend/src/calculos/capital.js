// Protecciones del efectivo: el capital del repartidor y el tope del cliente nuevo. Funciones puras, en centavos enteros.

function validarCentavos(valor, nombre) {
  if (!Number.isSafeInteger(valor) || valor < 0) {
    throw new TypeError(`${nombre} debe ser un entero de centavos no negativo (recibido: ${valor})`);
  }
}

/** Lo que el repartidor pone de su dinero: nada si el cliente ya pagó los productos (tarjeta o pago anticipado). */
function capitalDelPedido({ montoComidaCentavos, metodoPago, pagadoAnticipado }) {
  validarCentavos(montoComidaCentavos, "montoComidaCentavos");
  return metodoPago === "TARJETA" || pagadoAnticipado === true ? 0 : montoComidaCentavos;
}

/**
 * Capital que le queda con los pedidos que lleva. Nunca es negativo: el administrador pudo bajarle el máximo.
 * @param activos sus pedidos ASIGNADO y RECOGIDO
 */
function capitalDisponible(capitalMaximoCentavos, activos) {
  validarCentavos(capitalMaximoCentavos, "capitalMaximoCentavos");
  return Math.max(0, capitalMaximoCentavos - activos.reduce((total, p) => total + capitalDelPedido(p), 0));
}

/**
 * Por qué un cliente de la app no puede pagar este pedido en efectivo, o null si puede.
 * - CAPITAL: ningún repartidor tiene capital para pagarlo.
 * - EN_CURSO: es cliente nuevo y ya tiene otro pedido en efectivo en curso.
 * - TOPE: es cliente nuevo y los productos pasan del tope.
 * Con pedidosParaConfianza en 0 nadie es nuevo.
 * @param capitalMayorCentavos el mayor entre los repartidores activos; null si no hay ninguno
 */
function razonSinEfectivo({
  montoComidaCentavos, entregados, efectivoEnCurso, pedidosParaConfianza, topeEfectivoNuevoCentavos, capitalMayorCentavos,
}) {
  validarCentavos(montoComidaCentavos, "montoComidaCentavos");
  validarCentavos(topeEfectivoNuevoCentavos, "topeEfectivoNuevoCentavos");
  if (capitalMayorCentavos !== null && montoComidaCentavos > capitalMayorCentavos) return "CAPITAL";
  if (entregados >= pedidosParaConfianza) return null;
  if (efectivoEnCurso > 0) return "EN_CURSO";
  return montoComidaCentavos > topeEfectivoNuevoCentavos ? "TOPE" : null;
}

module.exports = { capitalDelPedido, capitalDisponible, razonSinEfectivo };
