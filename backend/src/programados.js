// Pedidos de la app programados para más tarde, siempre el mismo día. El negocio responde en cuanto llegan; a los
// repartidores se les ofrecen MINUTOS_ANTES antes de la entrega. ofrecidoEn dice que ya se ofreció.

const { MINUTOS_TRASLADO } = require("./limites");

const MINUTOS_ANTES = 45;
const MINUTO_MS = 60_000;

/** Para un where: los repartidores ya lo pueden ver y tomar. */
const YA_OFRECIDO = Object.freeze({ OR: [{ programadoPara: null }, { ofrecidoEn: { not: null } }] });
/** Para un where: aceptado, pero todavía no se ofrece. */
const APARTADO = Object.freeze({ estado: "PENDIENTE", programadoPara: { not: null }, ofrecidoEn: null });

const estaApartado = (p) => p.estado === "PENDIENTE" && p.programadoPara != null && p.ofrecidoEn == null;

/** Programados para antes de este momento ya se deben ofrecer. */
const limiteParaOfrecer = (instante) => new Date(instante.getTime() + MINUTOS_ANTES * MINUTO_MS);

/** Lo que se guarda cuando el negocio acepta uno programado: a qué hora debe estar listo, y si se ofrece de una vez. */
function datosAlAceptar(programadoPara, instante) {
  return {
    listoEstimado: new Date(Math.max(instante.getTime(), programadoPara.getTime() - MINUTOS_TRASLADO * MINUTO_MS)),
    ofrecidoEn: programadoPara <= limiteParaOfrecer(instante) ? instante : null,
  };
}

const HORA = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", hour: "numeric", minute: "2-digit", hour12: true });
/** "2:30 p.m." en hora de México. */
const textoHora = (instante) => HORA.format(instante);

module.exports = { APARTADO, MINUTOS_ANTES, YA_OFRECIDO, datosAlAceptar, estaApartado, limiteParaOfrecer, textoHora };
