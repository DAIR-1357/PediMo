const { test } = require("node:test");
const assert = require("node:assert/strict");
const { distanciaLineaRecta, aplicarFactor, metrosAKm } = require("../src/calculos/distancia");

test("distanciaLineaRecta con puntos conocidos", () => {
  const p = { latitud: 17.666, longitud: -99.38 };
  assert.equal(distanciaLineaRecta(p, p), 0);
  // Un grado de latitud mide unos 111.2 km.
  assert.equal(distanciaLineaRecta({ latitud: 0, longitud: 0 }, { latitud: 1, longitud: 0 }), 111195);
  // 0.01° de latitud en Atliaca: unos 1,112 m, en ambos sentidos.
  const norte = { latitud: 17.676, longitud: -99.38 };
  assert.equal(distanciaLineaRecta(p, norte), 1112);
  assert.equal(distanciaLineaRecta(norte, p), 1112);
});

test("distanciaLineaRecta rechaza puntos inválidos", () => {
  assert.throws(() => distanciaLineaRecta({ latitud: "17", longitud: -99 }, { latitud: 17, longitud: -99 }), TypeError);
  assert.throws(() => distanciaLineaRecta({ latitud: 91, longitud: 0 }, { latitud: 0, longitud: 0 }), TypeError);
  assert.throws(() => distanciaLineaRecta(null, { latitud: 0, longitud: 0 }), TypeError);
});

test("aplicarFactor multiplica y redondea en enteros", () => {
  assert.equal(aplicarFactor(1000, 130), 1300);
  assert.equal(aplicarFactor(1112, 130), 1446); // 1445.6
  assert.equal(aplicarFactor(0, 130), 0);
  assert.throws(() => aplicarFactor(1000, 99), RangeError);
  assert.throws(() => aplicarFactor(1000, 1.3), RangeError);
  assert.throws(() => aplicarFactor(-1, 130), TypeError);
});

test("metrosAKm sube a la centésima: nunca cobra un tramo menor", () => {
  assert.equal(metrosAKm(2000), "2.00");
  assert.equal(metrosAKm(2001), "2.01");
  assert.equal(metrosAKm(1446), "1.45");
  assert.equal(metrosAKm(0), "0.01", "la distancia guardada siempre es mayor que 0");
  assert.equal(metrosAKm(12345), "12.35");
});
