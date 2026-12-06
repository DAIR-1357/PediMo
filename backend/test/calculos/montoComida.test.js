const { test } = require("node:test");
const assert = require("node:assert/strict");
const { calcularMontoComida } = require("../../src/calculos/montoComida");

test("suma precio por cantidad: $300 del ejemplo del documento", () => {
  assert.equal(calcularMontoComida([{ precioCentavos: 12550, cantidad: 2 }, { precioCentavos: 4900, cantidad: 1 }]), 30000);
});

test("rechaza lista vacía, floats, negativos y montos fuera de rango", () => {
  assert.throws(() => calcularMontoComida([]), TypeError);
  assert.throws(() => calcularMontoComida([{ precioCentavos: 10.5, cantidad: 1 }]), TypeError);
  assert.throws(() => calcularMontoComida([{ precioCentavos: -1, cantidad: 1 }]), TypeError);
  assert.throws(() => calcularMontoComida([{ precioCentavos: 100, cantidad: 0 }]), TypeError);
  assert.throws(() => calcularMontoComida([{ precioCentavos: Number.MAX_SAFE_INTEGER, cantidad: 2 }]), RangeError);
});
