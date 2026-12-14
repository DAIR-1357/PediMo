const { test } = require("node:test");
const assert = require("node:assert/strict");
const { calcularRetenciones, ivaComision, quitarIva, tasasDeRetencion } = require("../../src/calculos/impuestos");
const { calcularNeto } = require("../../src/calculos/corte");

const IVA = 1600;
// Tasas de ejemplo, para probar la cuenta. Las reales las confirma el contador.
const EJEMPLO = { isrPb: 250, ivaPb: 800 };

test("el IVA se suma a la comisión: de $300 de venta, $30 y $4.80", () => {
  assert.equal(ivaComision({ comisionCentavos: 3000, descuentosCentavos: 0, ivaPb: IVA }), 480);
  assert.equal(ivaComision({ comisionCentavos: 3000, descuentosCentavos: 1000, ivaPb: IVA }), 320, "sobre lo que se factura");
  assert.equal(ivaComision({ comisionCentavos: 3000, descuentosCentavos: 5000, ivaPb: IVA }), 0);
  assert.equal(ivaComision({ comisionCentavos: 3000, descuentosCentavos: 0, ivaPb: 0 }), 0);
  assert.equal(calcularNeto({ comisionCentavos: 3000, ivaCentavos: 480 }).aPagarCentavos, 3480);
});

test("quitarIva redondea al centavo", () => {
  assert.deepEqual([quitarIva(11600, IVA), quitarIva(30000, IVA), quitarIva(30000, 0), quitarIva(0, IVA)], [10000, 25862, 30000, 0]);
  assert.throws(() => quitarIva(10.5, IVA), TypeError);
});

test("retenciones: sobre la venta sin IVA, y sin precios con IVA solo hay ISR", () => {
  const r = (preciosConIva) => calcularRetenciones({ ventasTarjetaCentavos: 30000, preciosConIva, ivaPb: IVA, tasas: EJEMPLO });
  assert.deepEqual(r(true), { retencionIsrCentavos: 647, retencionIvaCentavos: 2069 }); // base $258.62
  assert.deepEqual(r(false), { retencionIsrCentavos: 750, retencionIvaCentavos: 0 });
});

test("a quién se le retiene según su RFC", () => {
  const tasas = { conRfc: EJEMPLO, sinRfc: { isrPb: 2000, ivaPb: 1600 } };
  assert.equal(tasasDeRetencion("GOAA800101AB1", tasas), tasas.conRfc);
  assert.equal(tasasDeRetencion(null, tasas), tasas.sinRfc);
  assert.deepEqual(tasasDeRetencion("FON800101AB1", tasas), { isrPb: 0, ivaPb: 0 });
});

test("corte con todo: cada peso queda de un solo lado", () => {
  const r = calcularNeto({
    comisionCentavos: 6000, ivaCentavos: 960, cargosCentavos: 5000, retencionIsrCentavos: 647, retencionIvaCentavos: 2069,
    descuentosCentavos: 1000, saldoAnteriorCentavos: 500, compensacionesCentavos: 10500, comidaTarjetaCentavos: 30000,
  });
  // Debe $146.76 y tiene a favor $420: Pedimo le paga $273.24.
  assert.deepEqual([r.aPagarCentavos, r.pagoAlNegocioCentavos, r.saldoAFavorCentavos], [0, 27324, 0]);
  // Un pedido compensado se paga aunque no haya ventas; un reclamo que sobra pasa al siguiente corte.
  const solo = calcularNeto({ comisionCentavos: 0, compensacionesCentavos: 10500, descuentosCentavos: 2000 });
  assert.deepEqual([solo.pagoAlNegocioCentavos, solo.saldoAFavorCentavos], [10500, 2000]);
  // Lo retenido no se le paga, aunque tenga saldo.
  const retenido = calcularNeto({ comisionCentavos: 0, comidaTarjetaCentavos: 30000, retencionIsrCentavos: 3000, descuentosCentavos: 5000 });
  assert.deepEqual([retenido.pagoAlNegocioCentavos, retenido.saldoAFavorCentavos], [27000, 5000]);
});
