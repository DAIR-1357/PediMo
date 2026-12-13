// Horario del negocio para la app del cliente, en hora de México. Funciones puras.
// Formato guardado en Restaurante.horario: {"0":[["08:00","16:00"]], "1":[...], ...} con 0 = domingo.
// Un rango que cierra antes de abrir cruza la medianoche: ["18:00","02:00"] sigue abierto a la 1 am del día siguiente.

const { ErrorEntrada } = require("./entrada");

const MAX_RANGOS_POR_DIA = 3;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

const formatoMexico = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Mexico_City",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const NUMERO_DIA = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

function aMinutos(hora) {
  return Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
}

/** Día de la semana (0 = domingo) y minuto del día en México. */
function momentoMexico(instante) {
  const partes = Object.fromEntries(formatoMexico.formatToParts(instante).map((p) => [p.type, p.value]));
  return { dia: NUMERO_DIA[partes.weekday], minuto: Number(partes.hour) * 60 + Number(partes.minute) };
}

/** Valida lo que manda el negocio. null borra el horario (entonces manda solo el interruptor). */
function leerHorario(valor) {
  if (valor === null) return null;
  if (typeof valor !== "object" || Array.isArray(valor)) throw new ErrorEntrada("El horario no es válido");
  const horario = {};
  for (const [clave, rangos] of Object.entries(valor)) {
    if (!/^[0-6]$/.test(clave)) throw new ErrorEntrada("El horario tiene un día que no existe");
    if (!Array.isArray(rangos) || rangos.length > MAX_RANGOS_POR_DIA) {
      throw new ErrorEntrada(`El ${DIAS[clave]} puede tener hasta ${MAX_RANGOS_POR_DIA} horarios`);
    }
    horario[clave] = rangos.map((r) => {
      if (!Array.isArray(r) || r.length !== 2 || !r.every((h) => typeof h === "string" && HORA.test(h))) {
        throw new ErrorEntrada(`Revisa las horas del ${DIAS[clave]}: usa el formato 08:30`);
      }
      if (r[0] === r[1]) throw new ErrorEntrada(`En el ${DIAS[clave]} la hora de abrir y la de cerrar son iguales`);
      return [r[0], r[1]];
    });
  }
  return horario;
}

function dentroDeRango([abre, cierra], minuto) {
  const a = aMinutos(abre);
  const c = aMinutos(cierra);
  return a < c ? minuto >= a && minuto < c : minuto >= a;
}

/** Parte de un rango que cruzó la medianoche desde el día anterior. */
function dentroDeArrastre([abre, cierra], minuto) {
  const a = aMinutos(abre);
  const c = aMinutos(cierra);
  return a > c && minuto < c;
}

/** Abierto según el horario solamente. Sin horario: siempre. */
function dentroDeHorario(horario, instante) {
  if (!horario) return true;
  const { dia, minuto } = momentoMexico(instante);
  const hoy = horario[String(dia)] ?? [];
  const ayer = horario[String((dia + 6) % 7)] ?? [];
  return hoy.some((r) => dentroDeRango(r, minuto)) || ayer.some((r) => dentroDeArrastre(r, minuto));
}

/** El negocio recibe pedidos de la app: interruptor encendido y dentro del horario. */
function estaAbierto({ abierto, horario }, instante) {
  return Boolean(abierto) && dentroDeHorario(horario, instante);
}

/**
 * Siguiente apertura en los próximos 7 días, para mostrar "Abre el lunes a las 08:00".
 * @returns {{dia:string, hora:string, hoy:boolean} | null} null sin horario o sin ningún rango
 */
function proximaApertura(horario, instante) {
  if (!horario) return null;
  const { dia, minuto } = momentoMexico(instante);
  for (let salto = 0; salto < 8; salto += 1) {
    const d = (dia + salto) % 7;
    const aperturas = (horario[String(d)] ?? [])
      .map(([abre]) => abre)
      .filter((abre) => salto > 0 || aMinutos(abre) > minuto)
      .sort();
    if (aperturas.length > 0) return { dia: DIAS[d], hora: aperturas[0], hoy: salto === 0 };
  }
  return null;
}

module.exports = { leerHorario, estaAbierto, dentroDeHorario, proximaApertura, momentoMexico, DIAS };
