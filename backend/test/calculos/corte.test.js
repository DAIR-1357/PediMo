const { test } = require("node:test");
const assert = require("node:assert/strict");
const { resumirPedidos, calcularNeto, calcularCorte } = require("../../src/calculos/corte");
const { calcularPedido } = require("../../src/calculos");
const { PARAMETROS } = require("../fixtures/parametros");

const pedido = (estado, cambios = {}) => ({ id: 1, estado, montoComidaCentavos: 30000, comisionCentavos: 3000, ...cambios });

test("ejemplo del documento: $300 a 2 km entregado paga $30 de comisión", () => {
  const m = calcularPedido({ ...PARAMETROS, montoComida: "300", distanciaKm: "2" });
  const corte = calcularCorte({
    pedidos: [pedido("ENTREGADO", { montoComidaCentavos: m.montoComida, comisionCentavos: m.comisionRestaurante })],
  });
  assert.deepEqual(corte.entregados, { pedidos: 1, montoComidaCentavos: 30000, comisionCentavos: 3000 });
  assert.equal(corte.aPagarCentavos, 3000);
});

test("solo ENTREGADO suma comisión; los demás se agrupan aparte", () => {
  const estados = ["ENTREGADO", "ENTREGADO", "PENDIENTE", "ASIGNADO", "RECOGIDO", "CANCELADO", "DEVUELTO"];
  assert.deepEqual(calcularCorte({ pedidos: estados.map((e) => pedido(e)), descuentosCentavos: [1000, 550] }), {
    entregados: { pedidos: 2, montoComidaCentavos: 60000, comisionCentavos: 6000 },
    enCurso: { pedidos: 3, montoComidaCentavos: 90000 },
    cancelados: { pedidos: 2, montoComidaCentavos: 60000 },
    canceladosCobrados: 0,
    comisionCentavos: 6000,
    descuentosCentavos: 1550,
    saldoAnteriorCentavos: 0,
    compensacionesCentavos: 0,
    cargosCentavos: 0,
    ivaCentavos: 0,
    retencionIsrCentavos: 0,
    retencionIvaCentavos: 0,
    aPagarCentavos: 4450,
    saldoAFavorCentavos: 0,
    comidaTarjetaCentavos: 0,
    pagoAlNegocioCentavos: 0,
  });
});

test("sin pedidos todo es cero; descuentos mayores que la comisión dejan saldo a favor, no pago negativo", () => {
  assert.equal(calcularCorte({ pedidos: [] }).aPagarCentavos, 0);
  const r = calcularNeto({ comisionCentavos: 3000, descuentosCentavos: 5000 });
  assert.equal(r.aPagarCentavos, 0);
  assert.equal(r.saldoAFavorCentavos, 2000);
});

test("rechaza estados desconocidos, floats y negativos", () => {
  assert.throws(() => resumirPedidos(null), TypeError);
  assert.throws(() => resumirPedidos([pedido("OTRO")]), /estado desconocido/);
  assert.throws(() => resumirPedidos([pedido("ENTREGADO", { comisionCentavos: 10.5 })]), TypeError);
  assert.throws(() => resumirPedidos([pedido("CANCELADO", { montoComidaCentavos: -1 })]), TypeError);
  assert.throws(() => calcularCorte({ pedidos: [], descuentosCentavos: [-1] }), TypeError);
});
