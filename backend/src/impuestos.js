// Tasas de una semana y a quién se le aplican. Los cálculos están en calculos/impuestos.js.
// Cada corte usa las que había al empezar su lunes: cambiarlas a media semana aplica desde el lunes siguiente.

const { porcentajeABasePuntos } = require("./calculos/dinero");
const { calcularRetenciones, ivaComision, tasasDeRetencion } = require("./calculos/impuestos");
const { inicioDelDia, leerVigentes } = require("./configuracion");

const SIN_IMPUESTOS = Object.freeze({ ivaCentavos: 0, retencionIsrCentavos: 0, retencionIvaCentavos: 0 });

/** IVA y retenciones de una semana, para calculos/corte.js. */
async function impuestosDeSemana(cliente, { restauranteId, lunes, comisionCentavos, descuentosCentavos, ventasTarjetaCentavos }) {
  const p = await leerVigentes(cliente, inicioDelDia(lunes));
  if (p === null) return SIN_IMPUESTOS;
  const { preciosConIva, datosFiscales } = await cliente.restaurante.findUnique({
    where: { id: restauranteId }, select: { preciosConIva: true, datosFiscales: { select: { rfc: true } } },
  });
  const ivaPb = porcentajeABasePuntos(p.ivaPorcentaje);
  const tasas = tasasDeRetencion(datosFiscales?.rfc ?? null, {
    conRfc: { isrPb: porcentajeABasePuntos(p.retencionIsrConRfc), ivaPb: porcentajeABasePuntos(p.retencionIvaConRfc) },
    sinRfc: { isrPb: porcentajeABasePuntos(p.retencionIsrSinRfc), ivaPb: porcentajeABasePuntos(p.retencionIvaSinRfc) },
  });
  return {
    ivaCentavos: ivaComision({ comisionCentavos, descuentosCentavos, ivaPb: p.cobrarIvaComision ? ivaPb : 0 }),
    ...calcularRetenciones({ ventasTarjetaCentavos, preciosConIva, ivaPb, tasas }),
  };
}

module.exports = { impuestosDeSemana };
