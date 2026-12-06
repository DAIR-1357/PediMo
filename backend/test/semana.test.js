const { test } = require("node:test");
const assert = require("node:assert/strict");
const { lunesDe, razonDiaRechazado, semanaDeDescuento } = require("../src/semana");

const iso = (d) => d.toISOString().slice(0, 10);

test("lunesDe usa la fecha de México: el domingo a las 10 pm sigue siendo de la semana que termina", () => {
  assert.equal(iso(lunesDe(new Date("2026-12-07T04:00:00Z"))), "2026-11-30"); // domingo 6, 10 pm
  assert.equal(iso(lunesDe(new Date("2026-12-07T06:00:00Z"))), "2026-12-07"); // lunes 7, 12 am
  assert.equal(iso(lunesDe(new Date("2027-01-01T18:00:00Z"))), "2026-12-28"); // cambio de año
});

test("semanaDeDescuento salta las semanas que ya tienen corte", () => {
  const creado = new Date("2026-12-02T18:00:00Z");
  const lunes = ["2026-11-30", "2026-12-07"].map((d) => new Date(d));
  assert.equal(iso(semanaDeDescuento(creado, [])), "2026-11-30");
  assert.equal(iso(semanaDeDescuento(creado, lunes)), "2026-12-14");
});

const razon = (dia, ahora, semanaConCorte) => razonDiaRechazado({ dia: new Date(dia), ahora: new Date(ahora), semanaConCorte });

test("razonDiaRechazado: futuro nunca, hoy y ayer siempre, antes solo sin corte", () => {
  const miercoles = "2026-12-09T18:00:00Z"; // mediodía en México
  for (const corte of [false, true]) {
    assert.equal(razon("2026-12-10", miercoles, corte), "FUTURO");
    assert.equal(razon("2026-12-09", miercoles, corte), null);
    assert.equal(razon("2026-12-08", miercoles, corte), null);
  }
  for (const dia of ["2026-12-07", "2026-11-29"]) { // antier (misma semana) y hace 10 días
    assert.equal(razon(dia, miercoles, false), null);
    assert.equal(razon(dia, miercoles, true), "SEMANA_CON_CORTE");
  }
});

test("razonDiaRechazado: el día cambia a medianoche de México, no de UTC", () => {
  const domingo2359 = "2026-12-07T05:59:59Z";
  const lunes0000 = "2026-12-07T06:00:00Z";
  assert.equal(razon("2026-12-07", domingo2359, false), "FUTURO"); // en UTC ya es lunes
  assert.equal(razon("2026-12-07", lunes0000, false), null);
  // El sábado es ayer hasta que termina el domingo; después ya depende del corte.
  assert.equal(razon("2026-12-05", domingo2359, true), null);
  assert.equal(razon("2026-12-05", lunes0000, true), "SEMANA_CON_CORTE");
  assert.equal(razon("2026-12-06", lunes0000, true), null); // ayer, aunque sea de la semana cortada
});
