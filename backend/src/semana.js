// Semanas del corte: lunes a domingo, en hora de México. Los días son Date a medianoche UTC, como los campos @db.Date.

const DIA_MS = 24 * 60 * 60 * 1000;
const DIAS_PLAZO = 2; // el corte del domingo se paga hasta el martes

const formatoMexico = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Mexico_City",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function sumarDias(dia, dias) {
  return new Date(dia.getTime() + dias * DIA_MS);
}

function esLunes(dia) {
  return dia.getUTCDay() === 1;
}

/** Día de un instante según la fecha en México (las 10 pm del domingo ya son lunes en UTC). */
function diaMexico(instante) {
  const partes = Object.fromEntries(formatoMexico.formatToParts(instante).map((p) => [p.type, p.value]));
  return new Date(`${partes.year}-${partes.month}-${partes.day}T00:00:00.000Z`);
}

/** Lunes de la semana de un día. */
function lunesDelDia(dia) {
  return sumarDias(dia, -((dia.getUTCDay() + 6) % 7));
}

/** Lunes de la semana en que cae un instante, en hora de México. */
function lunesDe(instante) {
  return lunesDelDia(diaMexico(instante));
}

/**
 * Decide si se puede registrar un pedido con ese día. Función pura.
 * Hoy y ayer se aceptan siempre. Antes de ayer, solo si la semana no tiene corte:
 * un pedido agregado a una semana ya cortada no se cobraría.
 * @param {{dia:Date, ahora:Date, semanaConCorte:boolean}} datos ahora es un instante; dia, medianoche UTC
 * @returns {null|"FUTURO"|"SEMANA_CON_CORTE"} null si se acepta
 */
function razonDiaRechazado({ dia, ahora, semanaConCorte }) {
  const hoy = diaMexico(ahora);
  if (dia > hoy) return "FUTURO";
  if (dia >= sumarDias(hoy, -1)) return null;
  return semanaConCorte ? "SEMANA_CON_CORTE" : null;
}

/**
 * Semana en la que se descuenta un reclamo aprobado que aún no tiene corte: la de su creación o,
 * si esa ya se cortó, la siguiente sin corte. Así cada reclamo se descuenta en una sola semana.
 * @param {Date[]} lunesConCorte
 */
function semanaDeDescuento(creadoEn, lunesConCorte) {
  const cortadas = new Set(lunesConCorte.map((d) => d.getTime()));
  let lunes = lunesDe(creadoEn);
  while (cortadas.has(lunes.getTime())) lunes = sumarDias(lunes, 7);
  return lunes;
}

module.exports = { DIAS_PLAZO, sumarDias, esLunes, lunesDe, lunesDelDia, razonDiaRechazado, semanaDeDescuento };
