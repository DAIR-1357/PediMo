const { test } = require("node:test");
const assert = require("node:assert/strict");
const { puedeTomarPorDeuda, revisarDeuda } = require("../../src/calculos/deuda");

test("revisarDeuda: avisa al 80% y bloquea justo en el límite; en 0 no hay límite", () => {
  const revisar = (pendienteCentavos, topeCentavos = 30000) => revisarDeuda({ pendienteCentavos, topeCentavos });
  assert.deepEqual(revisar(-5000), { bloqueado: false, cerca: false });
  assert.deepEqual(revisar(23999), { bloqueado: false, cerca: false });
  assert.deepEqual(revisar(24000), { bloqueado: false, cerca: true });
  assert.deepEqual(revisar(29999), { bloqueado: false, cerca: true });
  assert.deepEqual(revisar(30000), { bloqueado: true, cerca: false });
  assert.deepEqual(revisar(99999, 0), { bloqueado: false, cerca: false });
  assert.throws(() => revisar(1.5), TypeError);
  assert.throws(() => revisar(0, -1), TypeError);
});

test("puedeTomarPorDeuda: con tarjeta siempre; en efectivo, debajo del límite", () => {
  const alLimite = { pendienteCentavos: 30000, topeCentavos: 30000 };
  assert.equal(puedeTomarPorDeuda({ metodoPago: "TARJETA" }, alLimite), true);
  assert.equal(puedeTomarPorDeuda({ metodoPago: "EFECTIVO" }, alLimite), false);
  assert.equal(puedeTomarPorDeuda({ metodoPago: "EFECTIVO" }, { ...alLimite, pendienteCentavos: 29999 }), true);
});
