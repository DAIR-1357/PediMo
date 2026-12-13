const { test } = require("node:test");
const assert = require("node:assert/strict");
const { limiteCalificar, resumenPublico, resumir } = require("../../src/calculos/calificacion");

test("se califica hasta 7 días después de entregado", () => {
  const creadoEn = new Date("2026-12-01T18:00:00Z");
  const entregadoEn = new Date("2026-12-02T18:00:00Z");
  assert.equal(limiteCalificar({ estado: "ENTREGADO", entregadoEn, creadoEn }).toISOString(), "2026-12-09T18:00:00.000Z");
  assert.equal(limiteCalificar({ estado: "ENTREGADO", entregadoEn: null, creadoEn }).toISOString(), "2026-12-08T18:00:00.000Z");
  assert.equal(limiteCalificar({ estado: "CANCELADO", entregadoEn: null, creadoEn }), null);
});

test("promedio con un decimal, público desde 5", () => {
  assert.deepEqual(resumir(4.666, 3), { promedio: 4.7, cantidad: 3 });
  assert.equal(resumir(null, 0), null);
  assert.equal(resumenPublico(null), null);
  assert.equal(resumenPublico({ promedio: 5, cantidad: 4 }), null);
  assert.deepEqual(resumenPublico({ promedio: 5, cantidad: 5 }), { promedio: 5, cantidad: 5 });
});
