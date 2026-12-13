// Cupones de Pedimo. Funciones puras, en centavos enteros.
// El cupón descuenta productos y envío al cliente. Nunca la cuota de servicio, la propina ni la prioridad.

const TIPOS_CUPON = Object.freeze(["MONTO", "ENVIO_GRATIS"]);

function validarCentavos(valor, nombre) {
  if (!Number.isSafeInteger(valor) || valor < 0) throw new TypeError(`${nombre} debe ser un entero de centavos no negativo (recibido: ${valor})`);
}

/** Cuánto descuenta en un pedido. montoCentavos solo en los de tipo MONTO. */
function descuentoCupon({ tipo, montoCentavos, montoComidaCentavos, tarifaClienteCentavos }) {
  if (!TIPOS_CUPON.includes(tipo)) throw new TypeError(`Tipo de cupón desconocido: ${tipo}`);
  validarCentavos(montoComidaCentavos, "montoComidaCentavos");
  validarCentavos(tarifaClienteCentavos, "tarifaClienteCentavos");
  if (tipo === "ENVIO_GRATIS") return tarifaClienteCentavos;
  validarCentavos(montoCentavos, "montoCentavos");
  return Math.min(montoCentavos, montoComidaCentavos + tarifaClienteCentavos);
}

/** Lo más que puede costarle a Pedimo. tarifaMayorCentavos: la tarifa de envío más alta, para los de envío gratis. */
function costoMaximoCupon({ tipo, montoCentavos, usosTotales, tarifaMayorCentavos }) {
  const porUso = tipo === "MONTO" ? montoCentavos : tarifaMayorCentavos;
  validarCentavos(porUso, "El costo por uso");
  validarCentavos(usosTotales, "usosTotales");
  return porUso * usosTotales;
}

/** @param hoy día en México, como Date a las 0 h UTC, igual que inicio y fin */
function estadoCupon({ activo, inicio, fin, usosTotales }, { hoy, usados }) {
  if (fin < hoy) return "TERMINADO";
  if (!activo) return "PAUSADO";
  if (usados >= usosTotales) return "AGOTADO";
  return inicio > hoy ? "PROGRAMADO" : "VIGENTE";
}

/** Por qué no se puede usar: "NO_VIGENTE" | "AGOTADO" | "USADO" | "MINIMO", o null. subtotalCentavos: productos sin descuento. */
function razonSinCupon(cupon, { hoy, usados, usadosCliente, subtotalCentavos }) {
  const estado = estadoCupon(cupon, { hoy, usados });
  if (estado === "AGOTADO") return "AGOTADO";
  if (estado !== "VIGENTE") return "NO_VIGENTE";
  if (usadosCliente >= cupon.usosPorCliente) return "USADO";
  return subtotalCentavos < cupon.minimoCentavos ? "MINIMO" : null;
}

module.exports = { TIPOS_CUPON, costoMaximoCupon, descuentoCupon, estadoCupon, razonSinCupon };
