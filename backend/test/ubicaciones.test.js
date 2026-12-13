const { test } = require("node:test");
const assert = require("node:assert/strict");
const { crearUbicaciones, VIGENCIA_MS, INTERVALO_MINIMO_MS } = require("../src/ubicaciones");

const PUNTO = { latitud: 17.67, longitud: -99.38, precision: 12 };

test("guarda solo el último punto y deja de darlo al vencer", () => {
  let ahora = new Date("2026-12-14T18:00:00Z");
  const u = crearUbicaciones({ ahora: () => ahora });
  assert.equal(u.leer(7), null);
  assert.equal(u.guardar(7, PUNTO), true);
  assert.deepEqual(u.leer(7), { ...PUNTO, actualizadaEn: ahora });

  ahora = new Date(ahora.getTime() + INTERVALO_MINIMO_MS);
  assert.equal(u.guardar(7, { latitud: 17.68, longitud: -99.38 }), true);
  assert.equal(u.leer(7).latitud, 17.68);
  assert.equal(u.leer(7).precision, null);

  ahora = new Date(ahora.getTime() + VIGENCIA_MS + 1);
  assert.equal(u.leer(7), null);
  assert.equal(u.contar(), 0);
});

test("ignora puntos más seguidos que el intervalo mínimo; borrar lo quita al momento", () => {
  let ahora = new Date("2026-12-14T18:00:00Z");
  const u = crearUbicaciones({ ahora: () => ahora });
  u.guardar(1, PUNTO);
  ahora = new Date(ahora.getTime() + INTERVALO_MINIMO_MS - 1);
  assert.equal(u.guardar(1, { latitud: 0, longitud: 0 }), false);
  assert.equal(u.leer(1).latitud, PUNTO.latitud);
  u.borrar(1);
  assert.equal(u.leer(1), null);
});

test("marcarPorLlegar: una vez por pedido; borrar lo olvida", () => {
  const u = crearUbicaciones();
  assert.equal(u.marcarPorLlegar(1, 10), true);
  assert.equal(u.marcarPorLlegar(1, 10), false);
  assert.equal(u.marcarPorLlegar(1, 11), true);
  u.borrar(1);
  assert.equal(u.marcarPorLlegar(1, 10), true);
});
