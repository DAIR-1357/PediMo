// Saldo del cliente: lo que se le devolvió sin tarjeta y todavía no usa. Funciones puras, en centavos enteros.
// Es una forma de pago, no un descuento: no cambia el total, la comisión, el mínimo ni el capital del repartidor.

/** Con tarjeta siempre queda esto por cobrar: el procesador no acepta cobros de $0 ni muy pequeños. */
const MINIMO_TARJETA_CENTAVOS = 1_000;

function validarCentavos(valor, nombre) {
  if (!Number.isSafeInteger(valor) || valor < 0) throw new TypeError(`${nombre} debe ser un entero de centavos no negativo (recibido: ${valor})`);
}

/** Cuánto de su saldo se usa en un pedido. Lo que sobre le queda. */
function saldoAplicable({ saldoCentavos, totalCentavos, metodoPago }) {
  validarCentavos(saldoCentavos, "saldoCentavos");
  validarCentavos(totalCentavos, "totalCentavos");
  const porCubrir = metodoPago === "TARJETA" ? Math.max(0, totalCentavos - MINIMO_TARJETA_CENTAVOS) : totalCentavos;
  return Math.min(saldoCentavos, porCubrir);
}

/** Primero a la tarjeta, hasta lo que se cobró en ella; lo demás, a su saldo. */
function repartirDevolucion({ devolucionCentavos, tarjetaCentavos }) {
  validarCentavos(devolucionCentavos, "devolucionCentavos");
  validarCentavos(tarjetaCentavos, "tarjetaCentavos");
  const aTarjetaCentavos = Math.min(devolucionCentavos, tarjetaCentavos);
  return { aTarjetaCentavos, aSaldoCentavos: devolucionCentavos - aTarjetaCentavos };
}

module.exports = { MINIMO_TARJETA_CENTAVOS, repartirDevolucion, saldoAplicable };
