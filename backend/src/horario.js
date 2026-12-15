// Horario del negocio para la app del cliente, en hora de México. Funciones puras.
// Formato guardado en Restaurante.horario: {"0":[["08:00","16:00"]], "1":[...], ...} con 0 = domingo.
// Un rango que cierra antes de abrir cruza la medianoche: ["18:00","02:00"] sigue abierto a la 1 am del día siguiente.
// Restaurante.fechasEspeciales: {"2026-12-25":[], "2026-12-31":[["09:00","14:00"]]}. Ese día mandan sobre el semanal; [] es cerrado.
// Restaurante.pausadoHasta: hasta ese instante no recibe pedidos, y después se abre solo. Uno que ya pasó no hace nada.
// Las funciones que reciben un negocio usan { abierto, horario, fechasEspeciales, pausadoHasta }.

const { ErrorEntrada, fechaISO, leerDia } = require("./entrada");
const { MINUTOS_TRASLADO } = require("./limites");
const { diaMexico, sumarDias } = require("./semana");

const MAX_RANGOS_POR_DIA = 3;
const MAX_FECHAS = 60;
const DIAS_FECHAS = 366; // hasta un año antes
const DIAS_BUSCAR_APERTURA = 60;
const PAUSAS = [15, 30, 60]; // minutos; además, "HOY"
const MINUTOS_DIA = 24 * 60;
const MINUTO_MS = 60_000;
const PROGRAMAR_CADA = 30; // minutos entre una hora y otra
const ANTICIPACION_MIN = 60;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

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

/** @param cuando "El lunes" o "El 25 de diciembre", para los mensajes */
function leerRangos(rangos, cuando) {
  if (!Array.isArray(rangos) || rangos.length > MAX_RANGOS_POR_DIA) throw new ErrorEntrada(`${cuando} puede tener hasta ${MAX_RANGOS_POR_DIA} horarios`);
  return rangos.map((r) => {
    if (!Array.isArray(r) || r.length !== 2 || !r.every((h) => typeof h === "string" && HORA.test(h))) {
      throw new ErrorEntrada(`${cuando}: revisa las horas y usa el formato 08:30`);
    }
    if (r[0] === r[1]) throw new ErrorEntrada(`${cuando}: la hora de abrir y la de cerrar son iguales`);
    return [r[0], r[1]];
  });
}

/** Valida lo que manda el negocio. null borra el horario (entonces manda solo el interruptor). */
function leerHorario(valor) {
  if (valor === null) return null;
  if (typeof valor !== "object" || Array.isArray(valor)) throw new ErrorEntrada("El horario no es válido");
  const horario = {};
  for (const [clave, rangos] of Object.entries(valor)) {
    if (!/^[0-6]$/.test(clave)) throw new ErrorEntrada("El horario tiene un día que no existe");
    horario[clave] = leerRangos(rangos, `El ${DIAS[clave]}`);
  }
  return horario;
}

const textoFecha = (dia) => `${dia.getUTCDate()} de ${MESES[dia.getUTCMonth()]}`;

/** Fechas con horario distinto. Las que ya pasaron se quitan. @returns null si no queda ninguna */
function leerFechasEspeciales(valor, instante) {
  if (valor === null) return null;
  if (typeof valor !== "object" || Array.isArray(valor)) throw new ErrorEntrada("Las fechas especiales no son válidas");
  const hoy = diaMexico(instante);
  const fechas = {};
  for (const clave of Object.keys(valor).sort()) {
    const dia = leerDia(clave);
    if (dia > sumarDias(hoy, DIAS_FECHAS)) throw new ErrorEntrada(`El ${textoFecha(dia)} está muy lejos: agrega fechas de hasta un año`);
    const rangos = leerRangos(valor[clave], `El ${textoFecha(dia)}`);
    // La de ayer todavía importa si su horario cruza la medianoche.
    if (dia >= sumarDias(hoy, -1)) fechas[clave] = rangos;
  }
  if (Object.keys(fechas).length > MAX_FECHAS) throw new ErrorEntrada(`Puedes guardar hasta ${MAX_FECHAS} fechas especiales`);
  return Object.keys(fechas).length > 0 ? fechas : null;
}

/** Rangos del día que está a `salto` días de ese instante. null: todo el día (sin horario semanal ni fecha especial). */
function rangosDelDia({ horario, fechasEspeciales }, salto, instante) {
  const especial = fechasEspeciales?.[fechaISO(sumarDias(diaMexico(instante), salto))];
  if (especial) return especial;
  return horario ? (horario[String((momentoMexico(instante).dia + salto + 7) % 7)] ?? []) : null;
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

/** Abierto según el horario y las fechas especiales solamente. Sin horario: siempre. */
function dentroDeHorario(negocio, instante) {
  const { minuto } = momentoMexico(instante);
  const hoy = rangosDelDia(negocio, 0, instante);
  const ayer = rangosDelDia(negocio, -1, instante) ?? [];
  return hoy === null || hoy.some((r) => dentroDeRango(r, minuto)) || ayer.some((r) => dentroDeArrastre(r, minuto));
}

const estaPausado = ({ pausadoHasta }, instante) => pausadoHasta != null && pausadoHasta > instante;

/** El negocio recibe pedidos de la app: interruptor encendido, sin pausa y dentro del horario. */
function estaAbierto(negocio, instante) {
  return Boolean(negocio.abierto) && !estaPausado(negocio, instante) && dentroDeHorario(negocio, instante);
}

const aHora = (minuto) => `${String(Math.floor(minuto / 60)).padStart(2, "0")}:${String(minuto % 60).padStart(2, "0")}`;

/**
 * Siguiente apertura, para mostrar "Abre el lunes a las 08:00". Con una pausa, cuando termina.
 * @returns {{dia:string, hora:string, hoy:boolean} | null} dia: "lunes" o, a más de una semana, "5 de enero".
 *   null si no se sabe, o si está abierto o solo lo detiene el interruptor
 */
function proximaApertura(negocio, instante) {
  const pausado = estaPausado(negocio, instante);
  const desde = pausado ? negocio.pausadoHasta : instante;
  const { dia, minuto } = momentoMexico(instante);
  const apertura = (salto, hora) => ({
    dia: salto <= 7 ? DIAS[(dia + salto) % 7] : textoFecha(sumarDias(diaMexico(instante), salto)),
    hora,
    hoy: salto === 0,
  });
  // Minutos desde la medianoche de hoy, hacia arriba: a esa hora la pausa ya terminó.
  const minutoDesde = pausado ? minuto + Math.ceil((desde - Math.floor(instante / MINUTO_MS) * MINUTO_MS) / MINUTO_MS) : minuto;
  if (pausado && dentroDeHorario(negocio, desde)) return apertura(Math.floor(minutoDesde / MINUTOS_DIA), aHora(minutoDesde % MINUTOS_DIA));
  if (!negocio.horario && !negocio.fechasEspeciales) return null;
  if (!pausado && !negocio.horario && rangosDelDia(negocio, 0, instante) === null) return null;
  for (let salto = 0; salto <= DIAS_BUSCAR_APERTURA; salto += 1) {
    const rangos = rangosDelDia(negocio, salto, instante) ?? [["00:00", "23:59"]];
    const aperturas = rangos
      .map(([abre]) => abre)
      .filter((abre) => salto * MINUTOS_DIA + aMinutos(abre) > minutoDesde)
      .sort();
    if (aperturas.length > 0) return apertura(salto, aperturas[0]);
  }
  return null;
}

/** Instante de un minuto del día de hoy en México. Desde 2022 no hay horario de verano: el día siempre dura 24 horas. */
function instanteDeHoy(minutoBuscado, instante) {
  const enPunto = Math.floor(instante.getTime() / MINUTO_MS) * MINUTO_MS;
  return new Date(enPunto + (minutoBuscado - momentoMexico(instante).minuto) * MINUTO_MS);
}

/**
 * Cuándo termina una pausa que empieza en ese instante.
 * @param pausa 15, 30 o 60 minutos, o "HOY": hasta la medianoche o, si a esa hora sigue abierto, hasta que cierra
 */
function finDePausa(pausa, negocio, instante) {
  if (PAUSAS.includes(pausa)) return new Date(instante.getTime() + pausa * MINUTO_MS);
  if (pausa !== "HOY") throw new ErrorEntrada("La pausa debe ser de 15, 30 o 60 minutos, o por hoy");
  const { minuto } = momentoMexico(instante);
  const cierreDe = (salto, hasta) => (rangosDelDia(negocio, salto, instante) ?? []).filter(([a, c]) => aMinutos(a) > aMinutos(c) && aMinutos(c) > hasta).map(([, c]) => aMinutos(c));
  // De madrugada, "hoy" es todavía la jornada de ayer.
  const deAyer = cierreDe(-1, minuto);
  if (deAyer.length > 0) return instanteDeHoy(Math.max(...deAyer), instante);
  return instanteDeHoy(MINUTOS_DIA + Math.max(0, ...cierreDe(0, -1)), instante);
}

/**
 * Horas a las que se puede programar una entrega para hoy, cada media hora. Con anticipación desde ahora, desde que el
 * negocio abre y desde que termina su pausa, para que alcance a prepararlo, y a más tardar a la hora en que cierra.
 * @param tolerancia minutos que se perdonan al confirmar, por lo que tardó en decidirse
 * @returns {Date[]} vacío si apagó su tienda, si hoy no tiene horario o si ya no alcanza
 */
function horasParaProgramar(negocio, instante, { tolerancia = 0 } = {}) {
  const rangosHoy = rangosDelDia(negocio, 0, instante);
  if (!negocio.abierto || rangosHoy === null) return [];
  const { minuto } = momentoMexico(instante);
  const anticipacion = Math.max(ANTICIPACION_MIN, negocio.tiempoPreparacionMin + MINUTOS_TRASLADO);
  const hoy = rangosHoy.map(([a, c]) => [aMinutos(a), aMinutos(c) > aMinutos(a) ? aMinutos(c) : MINUTOS_DIA]);
  const deAyer = (rangosDelDia(negocio, -1, instante) ?? [])
    .filter(([a, c]) => aMinutos(a) > aMinutos(c))
    .map(([a, c]) => [aMinutos(a) - MINUTOS_DIA, aMinutos(c)]);
  const finPausa = estaPausado(negocio, instante) ? negocio.pausadoHasta.getTime() + anticipacion * MINUTO_MS : 0;
  const horas = [];
  for (let m = 0; m < MINUTOS_DIA; m += PROGRAMAR_CADA) {
    const alcanza = ([abre, cierra]) => m >= abre + anticipacion && m <= cierra;
    const hora = instanteDeHoy(m, instante);
    if (m >= minuto + anticipacion - tolerancia && hora.getTime() >= finPausa && [...deAyer, ...hoy].some(alcanza)) horas.push(hora);
  }
  return horas;
}

/**
 * Desde cuándo cuenta el tiempo del negocio para responder un pedido programado que llegó en ese instante: si estaba
 * cerrado o en pausa, desde que abre hoy. Una pausa que termina otro día no cuenta: con ella no se puede programar,
 * así que el pedido llegó antes.
 */
function inicioDeRespuesta(negocio, instante) {
  const { pausadoHasta } = negocio;
  const enPausaHoy = estaPausado(negocio, instante) && diaMexico(pausadoHasta).getTime() === diaMexico(instante).getTime();
  const desde = enPausaHoy ? pausadoHasta : instante;
  if (dentroDeHorario(negocio, desde)) return desde;
  const { minuto } = momentoMexico(desde);
  const aperturas = (rangosDelDia(negocio, 0, desde) ?? []).map(([abre]) => aMinutos(abre)).filter((m) => m > minuto);
  return aperturas.length > 0 ? instanteDeHoy(Math.min(...aperturas), desde) : instante;
}

module.exports = {
  DIAS, dentroDeHorario, estaAbierto, estaPausado, finDePausa, horasParaProgramar, inicioDeRespuesta, leerFechasEspeciales, leerHorario, momentoMexico, proximaApertura, rangosDelDia,
};
