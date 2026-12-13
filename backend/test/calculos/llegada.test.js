const { test } = require("node:test");
const assert = require("node:assert/strict");
const { estadoLlegada, METROS_POR_LLEGAR } = require("../../src/calculos/llegada");

const CASA = { latitud: 17.676, longitud: -99.38 };

test("estadoLlegada: ya casi llega a 300 m o menos", () => {
  assert.equal(METROS_POR_LLEGAR, 300);
  assert.deepEqual(estadoLlegada({ latitud: 17.674, longitud: -99.38 }, CASA), { metros: 222, porLlegar: true });
  assert.deepEqual(estadoLlegada({ latitud: 17.671, longitud: -99.38 }, CASA), { metros: 556, porLlegar: false });
  assert.deepEqual(estadoLlegada(CASA, CASA), { metros: 0, porLlegar: true });
});

test("estadoLlegada: sin punto del repartidor o sin destino no se sabe", () => {
  assert.deepEqual(estadoLlegada(null, CASA), { metros: null, porLlegar: null });
  assert.deepEqual(estadoLlegada(CASA, null), { metros: null, porLlegar: null });
});
