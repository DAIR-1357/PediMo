// Bonos que Pedimo paga a los repartidores. Corre con los vencimientos, cada minuto. Nunca abona dos veces: lo impide la base.
//   META: el lunes revisa la semana que cerró. Lo repite hasta el martes, por las entregas que llegan tarde de un teléfono sin señal.
//     Usa las reglas que había al empezar esa semana: cambiarlas a la mitad no mueve la meta de nadie.
//   REFERIDO: en cuanto el invitado completa sus entregas dentro del plazo. Valen las reglas del día en que se dio de alta.

const { CUENTA_REPARTIDOR } = require("./avisos/destinos");
const { avisarCuenta } = require("./avisos/avisarCuenta");
const { bonoPorEntregas } = require("./calculos/bonos");
const { aCentavos, aPesos } = require("./calculos/dinero");
const { filtroVigencia } = require("./configuracion");
const { DIAS_PLAZO, diaMexico, lunesDe, sumarDias } = require("./semana");

const HORA_MS = 60 * 60_000;
const MAX_DIAS_REFERIDO = 90; // el mayor plazo que acepta rutas/admin/parametros.js

/** Primer instante de un día en hora de México, que no cambia de horario. */
const inicioDelDia = (dia) => new Date(dia.getTime() + 6 * HORA_MS);

const leerVigentes = (cliente, instante) => cliente.parametros.findFirst({ where: filtroVigencia(instante), orderBy: { vigenteDesde: "desc" } });

/** @returns { entregas, bonoCentavos } de esa semana, o null si estaba apagada */
async function leerMeta(cliente, lunes) {
  const p = await leerVigentes(cliente, inicioDelDia(lunes));
  const bonoCentavos = p === null ? 0 : aCentavos(p.bonoMeta);
  return bonoCentavos === 0 ? null : { entregas: p.metaEntregas, bonoCentavos };
}

/** @returns { entregas, dias, bonoCentavos } para quien se da de alta en ese instante, o null si está apagado */
async function leerReferidos(cliente, instante) {
  const p = await leerVigentes(cliente, instante);
  const bonoCentavos = p === null ? 0 : aCentavos(p.bonoReferido);
  return bonoCentavos === 0 ? null : { entregas: p.referidoEntregas, dias: p.referidoDias, bonoCentavos };
}

const contarEntregas = (cliente, repartidorId, desde, hasta) =>
  cliente.pedido.count({ where: { repartidorId, estado: "ENTREGADO", dia: { gte: desde, lte: hasta } } });

/** @returns el bono, o null si otro ciclo ya lo había creado */
async function crearBono(prisma, datos) {
  const { count } = await prisma.bonoRepartidor.createMany({ data: [datos], skipDuplicates: true });
  if (count === 0) return null;
  await prisma.auditoria.create({
    data: {
      entidad: "BonoRepartidor", entidadId: String(datos.repartidorId), accion: datos.tipo, usuario: "sistema",
      valorNuevo: { montoPesos: datos.monto, entregas: datos.entregas, ...(datos.invitadoId ? { invitadoId: datos.invitadoId } : { semana: datos.semana.toISOString().slice(0, 10) }) },
    },
  });
  return datos;
}

async function abonarMetas(prisma, ahora) {
  const lunesActual = lunesDe(ahora);
  if (diaMexico(ahora) >= sumarDias(lunesActual, DIAS_PLAZO)) return [];
  const semana = sumarDias(lunesActual, -7);
  const meta = await leerMeta(prisma, semana);
  if (meta === null) return [];
  const dia = sumarDias(semana, 6);
  const entregados = await prisma.pedido.groupBy({
    by: ["repartidorId"], where: { estado: "ENTREGADO", repartidorId: { not: null }, dia: { gte: semana, lte: dia } }, _count: { _all: true },
  });
  const abonados = new Set((await prisma.bonoRepartidor.findMany({ where: { semana }, select: { repartidorId: true } })).map((b) => b.repartidorId));
  const creados = [];
  for (const { repartidorId, _count } of entregados) {
    const bonoCentavos = abonados.has(repartidorId) ? 0 : bonoPorEntregas(meta, _count._all);
    if (bonoCentavos > 0) creados.push(await crearBono(prisma, { repartidorId, tipo: "META", monto: aPesos(bonoCentavos), entregas: meta.entregas, dia, semana, creadoEn: ahora }));
  }
  return creados.filter(Boolean);
}

async function abonarReferidos(prisma, ahora) {
  const hoy = diaMexico(ahora);
  const invitados = await prisma.repartidor.findMany({
    where: {
      invitadoPorId: { not: null }, bonoPorInvitarlo: null, invitadoPor: { estado: { not: "BAJA" } },
      fechaAlta: { gte: new Date(ahora.getTime() - (MAX_DIAS_REFERIDO + DIAS_PLAZO + 1) * 24 * HORA_MS) },
    },
    select: { id: true, invitadoPorId: true, fechaAlta: true },
  });
  const creados = [];
  for (const { id, invitadoPorId, fechaAlta } of invitados) {
    const regla = await leerReferidos(prisma, fechaAlta);
    if (regla === null) continue;
    const alta = diaMexico(fechaAlta);
    const bonoCentavos = bonoPorEntregas(regla, await contarEntregas(prisma, id, alta, sumarDias(alta, regla.dias - 1)));
    if (bonoCentavos > 0) {
      creados.push(await crearBono(prisma, { repartidorId: invitadoPorId, tipo: "REFERIDO", monto: aPesos(bonoCentavos), entregas: regla.entregas, dia: hoy, invitadoId: id, creadoEn: ahora }));
    }
  }
  return creados.filter(Boolean);
}

/** @returns los bonos que se crearon en este ciclo */
async function abonarBonos(prisma, ahora, { enviarAviso = null } = {}) {
  const creados = [...(await abonarMetas(prisma, ahora)), ...(await abonarReferidos(prisma, ahora))];
  for (const { repartidorId, tipo, monto } of creados) {
    const texto = tipo === "META" ? "Completaste la meta de la semana" : "Tu invitado completó sus entregas";
    await avisarCuenta(prisma, enviarAviso, { repartidorId }, { titulo: `Ganaste un bono de $${monto}`, texto, ...CUENTA_REPARTIDOR }, { ahora });
  }
  return creados;
}

module.exports = { abonarBonos, contarEntregas, leerMeta, leerReferidos };
