const { test } = require("node:test");
const assert = require("node:assert/strict");
const { tarifaMinimaCentavos } = require("../src/tarifaMinima");
const { OPCIONES_ENVIO } = require("./fixtures/parametros");

test("con 10% de comisión y $15 de pago mínimo, la tarifa mínima es $17", () => {
  assert.equal(tarifaMinimaCentavos(OPCIONES_ENVIO), 1700);
});

test("la tarifa mínima sigue a los parámetros y respeta el límite exacto", () => {
  assert.equal(tarifaMinimaCentavos({ comisionEnvioPb: 0, pagoMinimoCentavos: 1500 }), 1500);
  assert.equal(tarifaMinimaCentavos({ comisionEnvioPb: 1000, pagoMinimoCentavos: 1800 }), 2000); // 90% de $20 = $18
  assert.equal(tarifaMinimaCentavos({ comisionEnvioPb: 1000, pagoMinimoCentavos: 1801 }), 2100);
});

test("con 100% de comisión ninguna tarifa alcanza", () => {
  assert.equal(tarifaMinimaCentavos({ comisionEnvioPb: 10000, pagoMinimoCentavos: 1500 }), null);
});
