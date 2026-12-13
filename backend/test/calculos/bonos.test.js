const { test } = require("node:test");
const assert = require("node:assert/strict");
const { bonoPorEntregas } = require("../../src/calculos/bonos");

test("bonoPorEntregas: justo en la meta gana; con una menos, no; con bono en 0, tampoco", () => {
  const regla = { entregas: 30, bonoCentavos: 10000 };
  assert.deepEqual([29, 30, 45].map((n) => bonoPorEntregas(regla, n)), [0, 10000, 10000]);
  assert.equal(bonoPorEntregas({ ...regla, bonoCentavos: 0 }, 30), 0);
  for (const mal of [{ ...regla, entregas: 0 }, { ...regla, bonoCentavos: 10.5 }]) assert.throws(() => bonoPorEntregas(mal, 1), TypeError);
  assert.throws(() => bonoPorEntregas(regla, -1), TypeError);
});
