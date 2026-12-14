// IVA de la comisión y retenciones al negocio en su corte. Funciones puras, en centavos enteros y puntos base (16% = 1600).
// Las tasas vienen de la configuración (tabla Parametros): aquí no hay valores por defecto.

const { aplicarPorcentaje } = require("./dinero");
const { validarPorcentajePb } = require("./comisiones");

function validarCentavos(valor, nombre) {
  if (!Number.isSafeInteger(valor) || valor < 0) throw new TypeError(`${nombre} debe ser un entero de centavos no negativo (recibido: ${valor})`);
}

/** $116.00 con 16% → $100.00. Al centavo, medio hacia arriba. */
function quitarIva(centavos, ivaPb) {
  validarCentavos(centavos, "El monto con IVA");
  validarPorcentajePb(ivaPb, "El IVA");
  const divisor = 10_000 + ivaPb;
  const numerador = centavos * 10_000 * 2 + divisor;
  if (!Number.isSafeInteger(numerador)) throw new RangeError("Monto fuera de rango");
  return Math.floor(numerador / (divisor * 2));
}

/**
 * Se suma a la comisión: el negocio paga las dos. Se calcula sobre lo que se factura, la comisión menos los reclamos.
 * @param ivaPb 0: no se cobra
 */
function ivaComision({ comisionCentavos, descuentosCentavos, ivaPb }) {
  validarCentavos(comisionCentavos, "La comisión");
  validarCentavos(descuentosCentavos, "Los descuentos");
  validarPorcentajePb(ivaPb, "El IVA");
  return aplicarPorcentaje(Math.max(0, comisionCentavos - descuentosCentavos), ivaPb);
}

/**
 * A quién se le retiene: RFC de persona física (13 caracteres), tasas con RFC; sin datos fiscales, tasas sin RFC;
 * de empresa (12), nada.
 * @param tasas { conRfc: { isrPb, ivaPb }, sinRfc: { isrPb, ivaPb } }
 */
function tasasDeRetencion(rfc, { conRfc, sinRfc }) {
  if (rfc === null) return sinRfc;
  return rfc.length === 13 ? conRfc : { isrPb: 0, ivaPb: 0 };
}

/**
 * Solo de las ventas con tarjeta: es el dinero que pasa por Pedimo. Se calcula sobre la venta sin su IVA.
 * Si sus precios no llevan IVA, no hay IVA que retener.
 * @param ivaPb el de sus ventas
 * @param tasas { isrPb, ivaPb }
 */
function calcularRetenciones({ ventasTarjetaCentavos, preciosConIva, ivaPb, tasas }) {
  const baseCentavos = preciosConIva ? quitarIva(ventasTarjetaCentavos, ivaPb) : ventasTarjetaCentavos;
  validarCentavos(baseCentavos, "Las ventas con tarjeta");
  validarPorcentajePb(tasas.isrPb, "La retención de ISR");
  validarPorcentajePb(tasas.ivaPb, "La retención de IVA");
  return {
    retencionIsrCentavos: aplicarPorcentaje(baseCentavos, tasas.isrPb),
    retencionIvaCentavos: preciosConIva ? aplicarPorcentaje(baseCentavos, tasas.ivaPb) : 0,
  };
}

module.exports = { calcularRetenciones, ivaComision, quitarIva, tasasDeRetencion };
