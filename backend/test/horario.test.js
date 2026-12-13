const { test } = require("node:test");
const assert = require("node:assert/strict");
const { leerHorario, estaAbierto, proximaApertura, momentoMexico } = require("../src/horario");

// México (America/Mexico_City) está en UTC-6 todo el año desde 2022.
const mx = (texto) => new Date(`${texto}-06:00`);

test("momentoMexico usa la hora de México, no la de UTC", () => {
  // Domingo 13 de diciembre de 2026, 23:30 en México = lunes 05:30 UTC.
  assert.deepEqual(momentoMexico(mx("2026-12-13T23:30:00")), { dia: 0, minuto: 23 * 60 + 30 });
});

test("estaAbierto: necesita el interruptor encendido y estar dentro del horario", () => {
  const horario = { 1: [["08:00", "16:00"]] }; // lunes
  const lunes10 = mx("2026-12-14T10:00:00");
  assert.equal(estaAbierto({ abierto: true, horario }, lunes10), true);
  assert.equal(estaAbierto({ abierto: false, horario }, lunes10), false);
  assert.equal(estaAbierto({ abierto: true, horario }, mx("2026-12-14T16:00:00")), false, "a la hora de cerrar ya cerró");
  assert.equal(estaAbierto({ abierto: true, horario }, mx("2026-12-14T07:59:00")), false);
  assert.equal(estaAbierto({ abierto: true, horario }, mx("2026-12-15T10:00:00")), false, "el martes no abre");
});

test("estaAbierto: sin horario manda el interruptor", () => {
  assert.equal(estaAbierto({ abierto: true, horario: null }, new Date()), true);
  assert.equal(estaAbierto({ abierto: false, horario: null }, new Date()), false);
});

test("estaAbierto: un rango que cruza la medianoche sigue abierto el día siguiente", () => {
  const horario = { 5: [["18:00", "02:00"]] }; // viernes
  assert.equal(estaAbierto({ abierto: true, horario }, mx("2026-12-18T23:00:00")), true, "viernes 11 pm");
  assert.equal(estaAbierto({ abierto: true, horario }, mx("2026-12-19T01:30:00")), true, "sábado 1:30 am");
  assert.equal(estaAbierto({ abierto: true, horario }, mx("2026-12-19T02:00:00")), false, "sábado 2 am");
  assert.equal(estaAbierto({ abierto: true, horario }, mx("2026-12-18T01:00:00")), false, "viernes 1 am: el jueves no abre");
});

test("proximaApertura: hoy más tarde, otro día o nada", () => {
  const horario = { 1: [["08:00", "12:00"], ["17:00", "21:00"]], 3: [["09:00", "14:00"]] };
  assert.deepEqual(proximaApertura(horario, mx("2026-12-14T13:00:00")), { dia: "lunes", hora: "17:00", hoy: true });
  assert.deepEqual(proximaApertura(horario, mx("2026-12-14T22:00:00")), { dia: "miércoles", hora: "09:00", hoy: false });
  assert.deepEqual(proximaApertura({ 1: [["08:00", "12:00"]] }, mx("2026-12-14T13:00:00")), { dia: "lunes", hora: "08:00", hoy: false });
  assert.equal(proximaApertura(null, new Date()), null);
  assert.equal(proximaApertura({}, new Date()), null);
});

test("leerHorario valida días, horas y rangos", () => {
  assert.deepEqual(leerHorario({ 0: [["08:00", "14:30"]] }), { 0: [["08:00", "14:30"]] });
  assert.equal(leerHorario(null), null);
  assert.throws(() => leerHorario({ 7: [] }), /día que no existe/);
  assert.throws(() => leerHorario({ 1: [["8:00", "14:00"]] }), /formato 08:30/);
  assert.throws(() => leerHorario({ 1: [["24:00", "14:00"]] }), /formato/);
  assert.throws(() => leerHorario({ 1: [["10:00", "10:00"]] }), /iguales/);
  assert.throws(() => leerHorario({ 1: [["01:00", "02:00"], ["03:00", "04:00"], ["05:00", "06:00"], ["07:00", "08:00"]] }), /hasta 3/);
  assert.throws(() => leerHorario([]), /no es válido/);
});
