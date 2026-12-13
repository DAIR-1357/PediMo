const { test } = require("node:test");
const assert = require("node:assert/strict");
const { finDePausa, leerFechasEspeciales, horasParaProgramar, inicioDeRespuesta, leerHorario, estaAbierto, proximaApertura, momentoMexico } = require("../src/horario");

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
  assert.deepEqual(proximaApertura({ horario }, mx("2026-12-14T13:00:00")), { dia: "lunes", hora: "17:00", hoy: true });
  assert.deepEqual(proximaApertura({ horario }, mx("2026-12-14T22:00:00")), { dia: "miércoles", hora: "09:00", hoy: false });
  assert.deepEqual(proximaApertura({ horario: { 1: [["08:00", "12:00"]] } }, mx("2026-12-14T13:00:00")), { dia: "lunes", hora: "08:00", hoy: false });
  assert.equal(proximaApertura({ horario: null }, new Date()), null);
  assert.equal(proximaApertura({ horario: {} }, new Date()), null);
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

const horasMx = (lista) => lista.map((h) => new Date(h.getTime() - 6 * 3_600_000).toISOString().slice(5, 16));
const TIENDA = { abierto: true, tiempoPreparacionMin: 20 };

test("horasParaProgramar: cada media hora, con una hora desde ahora y desde que abre, hasta que cierra", () => {
  const horario = { 1: [["08:00", "12:00"], ["17:00", "19:10"]] };
  assert.deepEqual(horasMx(horasParaProgramar({ ...TIENDA, horario }, mx("2026-12-14T10:01:30"))), ["12-14T11:30", "12-14T12:00", "12-14T18:00", "12-14T18:30", "12-14T19:00"]);
  assert.equal(horasMx(horasParaProgramar({ ...TIENDA, horario }, mx("2026-12-14T06:00:00")))[0], "12-14T09:00");
  // Con 60 minutos de preparación hacen falta 75.
  assert.equal(horasMx(horasParaProgramar({ ...TIENDA, tiempoPreparacionMin: 60, horario }, mx("2026-12-14T10:00:00")))[0], "12-14T11:30");
});

test("horasParaProgramar: nunca pasa al día siguiente; apagado o sin horario, ninguna", () => {
  const horario = { 1: [["18:00", "02:00"]] };
  const tarde = horasMx(horasParaProgramar({ ...TIENDA, horario }, mx("2026-12-14T21:40:00")));
  assert.deepEqual(tarde, ["12-14T23:00", "12-14T23:30"]);
  assert.deepEqual(horasMx(horasParaProgramar({ ...TIENDA, horario }, mx("2026-12-15T00:10:00"))), ["12-15T01:30", "12-15T02:00"], "martes de madrugada");
  assert.deepEqual(horasParaProgramar({ ...TIENDA, horario }, mx("2026-12-14T23:00:00")), []);
  assert.deepEqual(horasParaProgramar({ ...TIENDA, abierto: false, horario }, mx("2026-12-14T10:00:00")), []);
  assert.deepEqual(horasParaProgramar({ ...TIENDA, horario: null }, mx("2026-12-14T10:00:00")), []);
});

test("inicioDeRespuesta: abierto, en ese momento; cerrado, cuando abre hoy", () => {
  const horario = { 1: [["08:00", "12:00"], ["17:00", "21:00"]] };
  const desde = (hora) => horasMx([inicioDeRespuesta({ horario }, mx(`2026-12-14T${hora}:00`))])[0];
  assert.deepEqual([desde("09:15"), desde("06:30"), desde("13:20"), desde("22:00")], ["12-14T09:15", "12-14T08:00", "12-14T17:00", "12-14T22:00"]);
});

test("fechas especiales: mandan sobre el horario semanal, y una cerrada busca la siguiente apertura", () => {
  const horario = { 1: [["08:00", "16:00"]], 2: [["08:00", "16:00"]] };
  const negocio = { ...TIENDA, horario, fechasEspeciales: { "2026-12-14": [], "2026-12-15": [["10:00", "12:00"]] } };
  assert.equal(estaAbierto(negocio, mx("2026-12-14T10:00:00")), false, "cerrado por la fecha");
  assert.deepEqual(proximaApertura(negocio, mx("2026-12-14T07:00:00")), { dia: "martes", hora: "10:00", hoy: false });
  assert.deepEqual(horasParaProgramar(negocio, mx("2026-12-14T07:00:00")), []);
  assert.equal(estaAbierto(negocio, mx("2026-12-15T09:00:00")), false);
  assert.equal(estaAbierto(negocio, mx("2026-12-15T11:00:00")), true);
  assert.equal(estaAbierto(negocio, mx("2026-12-21T10:00:00")), true, "el otro lunes es normal");
  // Vacaciones: a más de una semana se dice la fecha.
  const vacaciones = { ...TIENDA, horario: { 1: [["08:00", "16:00"]] }, fechasEspeciales: { "2026-12-14": [], "2026-12-21": [], "2026-12-28": [] } };
  assert.deepEqual(proximaApertura(vacaciones, mx("2026-12-14T10:00:00")), { dia: "4 de enero", hora: "08:00", hoy: false });
});

test("fechas especiales sin horario semanal: solo cambia ese día", () => {
  const negocio = { ...TIENDA, horario: null, fechasEspeciales: { "2026-12-25": [] } };
  assert.equal(estaAbierto(negocio, mx("2026-12-24T23:00:00")), true);
  assert.equal(estaAbierto(negocio, mx("2026-12-25T12:00:00")), false);
  assert.deepEqual(proximaApertura(negocio, mx("2026-12-25T12:00:00")), { dia: "sábado", hora: "00:00", hoy: false });
  assert.equal(proximaApertura(negocio, mx("2026-12-24T12:00:00")), null, "ya está abierto");
});

test("leerFechasEspeciales: valida, ordena y quita las que ya pasaron", () => {
  const hoy = mx("2026-12-14T10:00:00");
  assert.deepEqual(Object.keys(leerFechasEspeciales({ "2026-12-31": [], "2026-12-25": [["09:00", "14:00"]], "2026-12-01": [] }, hoy)), ["2026-12-25", "2026-12-31"]);
  assert.equal(leerFechasEspeciales({ "2026-12-01": [] }, hoy), null);
  assert.equal(leerFechasEspeciales(null, hoy), null);
  assert.throws(() => leerFechasEspeciales({ "2026-02-30": [] }, hoy), /Fecha inválida/);
  assert.throws(() => leerFechasEspeciales({ "2028-01-01": [] }, hoy), /hasta un año/);
  assert.throws(() => leerFechasEspeciales({ "2026-12-25": [["09:00", "09:00"]] }, hoy), /25 de diciembre.*iguales/);
  assert.throws(() => leerFechasEspeciales([], hoy), /no son válidas/);
});

test("pausa: cierra hasta que termina y después se abre solo", () => {
  const horario = { 1: [["08:00", "16:00"]] };
  const negocio = { ...TIENDA, horario, pausadoHasta: mx("2026-12-14T10:30:20") };
  assert.equal(estaAbierto(negocio, mx("2026-12-14T10:00:00")), false);
  assert.equal(estaAbierto(negocio, mx("2026-12-14T10:31:00")), true);
  assert.deepEqual(proximaApertura(negocio, mx("2026-12-14T10:00:20")), { dia: "lunes", hora: "10:31", hoy: true });
  assert.equal(horasMx(horasParaProgramar(negocio, mx("2026-12-14T10:00:20")))[0], "12-14T12:00", "una hora desde que termina");
  assert.deepEqual(horasMx([inicioDeRespuesta(negocio, mx("2026-12-14T10:10:00"))]), ["12-14T10:30"]);
  // Termina después de la hora de cerrar: la siguiente apertura es la del horario.
  const tarde = { ...negocio, pausadoHasta: mx("2026-12-14T16:30:00") };
  assert.deepEqual(proximaApertura(tarde, mx("2026-12-14T15:40:00")), { dia: "lunes", hora: "08:00", hoy: false });
});

test("finDePausa: minutos, o por hoy hasta que termina la jornada", () => {
  const normal = { horario: { 1: [["08:00", "16:00"]] } };
  const nocturno = { horario: { 1: [["18:00", "02:00"]] } };
  const fin = (...datos) => horasMx([finDePausa(...datos)])[0];
  assert.equal(fin(15, normal, mx("2026-12-14T10:00:00")), "12-14T10:15");
  assert.equal(fin("HOY", normal, mx("2026-12-14T10:00:00")), "12-15T00:00");
  assert.equal(fin("HOY", { horario: null }, mx("2026-12-14T10:00:00")), "12-15T00:00");
  assert.equal(fin("HOY", nocturno, mx("2026-12-14T20:00:00")), "12-15T02:00");
  assert.equal(fin("HOY", nocturno, mx("2026-12-15T01:00:00")), "12-15T02:00", "de madrugada, la jornada es la de ayer");
  assert.throws(() => finDePausa(20, normal, new Date()), /15, 30 o 60/);
  // Por hoy no mueve el plazo de un pedido que llegó antes de pausar.
  const negocio = { ...normal, pausadoHasta: mx("2026-12-15T00:00:00") };
  assert.deepEqual(horasMx([inicioDeRespuesta(negocio, mx("2026-12-14T10:00:00"))]), ["12-14T10:00"]);
});
