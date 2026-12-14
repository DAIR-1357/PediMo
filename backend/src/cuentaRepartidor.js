// Cuenta de un repartidor con Pedimo. La usan el administrador (para cobrarle y pagarle) y el repartidor (para verla).
// Corte semanal: el domingo se cierra y, si Pedimo le debe, se le paga a más tardar el martes.

const { calcularCuentaRepartidor, porPagarEnCorte } = require("./calculos/reporte");
const { repartirCancelacion } = require("./calculos/cancelacion");
const { CAMPOS_BONO, presentarBono } = require("./presentarBono");
const { aCentavos } = require("./calculos/dinero");
const { CAMPOS_COBRO, desistio, montosCobrados } = require("./desistir");
const { DIAS_PLAZO, lunesDe, sumarDias } = require("./semana");
const { fechaISO } = require("./entrada");

const MAX_MOVIMIENTOS = 20;

/** Último corte cerrado: la semana que terminó el domingo pasado. */
function corteVigente(instante) {
  const hasta = sumarDias(lunesDe(instante), -1);
  return { desde: sumarDias(hasta, -6), hasta, plazo: sumarDias(hasta, DIAS_PLAZO) };
}

const presentarCorte = ({ desde, hasta, plazo }) => ({ desde: fechaISO(desde), hasta: fechaISO(hasta), plazoPago: fechaISO(plazo) });

/** Lo que se le devolvió a un cliente y le toca pagar a él. */
const presentarReembolso = (r) => ({ pedidoId: r.pedidoId, dia: fechaISO(r.dia), montoCentavos: aCentavos(r.monto) });

const presentarPago = (p) => ({ id: p.id, fecha: p.fecha.toISOString(), montoCentavos: aCentavos(p.monto), comprobante: p.comprobante });

/** Lo que movió en su cuenta un pedido con tarjeta que canceló después de recogerlo, o que el cliente canceló cuando ya lo había tomado. */
function presentarCancelacion(p) {
  const montos = montosCobrados(p);
  const r = p.causaCancelacion === null || desistio(p) ? null : repartirCancelacion({ causa: p.causaCancelacion, ...montos });
  return {
    pedidoId: p.id,
    dia: fechaISO(p.dia),
    causa: p.causaCancelacion, // null: en revisión
    pagoCentavos: desistio(p) ? montos.pagoRepartidorCentavos : (r?.pagoRepartidorCentavos ?? 0),
    descuentoCentavos: r?.descuentoRepartidorCentavos ?? 0,
  };
}

/** Pedido en el formato de calculos/reporte.js. */
function paraCuenta(p) {
  const conTarjeta = p.metodoPago === "TARJETA";
  const { comisionCentavos, ...montos } = montosCobrados(p);
  return {
    ...montos,
    id: p.id,
    estado: p.estado,
    causaCancelacion: p.causaCancelacion,
    // Con pago anticipado o con tarjeta el repartidor no paga ni cobra la comida: no usa su capital.
    montoComidaCentavos: p.pagadoAnticipado || conTarjeta ? 0 : montos.montoComidaCentavos,
    pagadoConTarjeta: conTarjeta,
    descuentoCentavos: p.causaCancelacion === null ? 0 : presentarCancelacion(p).descuentoCentavos,
  };
}

/**
 * @param instante para saber cuál es el último corte cerrado
 * @returns {{ cuenta: object, entregas: object[], pagos: object[], bonos: object[], cancelaciones: object[], reembolsos: object[], corte: object }}
 *   cuenta.porPagarCentavos: lo que Pedimo le debe del último corte y no le ha pagado
 */
async function leerCuenta(cliente, repartidorId, instante) {
  const pedidos = await cliente.pedido.findMany({
    where: {
      repartidorId,
      OR: [{ estado: { in: ["ASIGNADO", "RECOGIDO", "ENTREGADO"] } }, { porResolver: true }, { causaCancelacion: { not: null } }],
    },
    select: { ...CAMPOS_COBRO, id: true, dia: true, estado: true, pagadoAnticipado: true, metodoPago: true, porResolver: true },
    orderBy: { id: "desc" },
  });
  const entregas = await cliente.entregaEfectivo.findMany({ where: { repartidorId }, orderBy: { id: "desc" } });
  const pagos = await cliente.pagoRepartidor.findMany({ where: { repartidorId }, orderBy: { id: "desc" } });
  const bonos = await cliente.bonoRepartidor.findMany({ where: { repartidorId }, select: CAMPOS_BONO, orderBy: { id: "desc" } });
  const reembolsos = await cliente.reembolso.findMany({
    where: { responsable: "REPARTIDOR", pedido: { repartidorId } }, select: { pedidoId: true, monto: true, dia: true }, orderBy: { id: "desc" },
  });
  const corte = corteVigente(instante);
  const calcular = (lista, susBonos, susReembolsos) =>
    calcularCuentaRepartidor({
      pedidos: lista.map(paraCuenta),
      entregasCentavos: entregas.map((e) => aCentavos(e.montoEntregado)),
      pagosCentavos: pagos.map((p) => aCentavos(p.monto)),
      bonosCentavos: susBonos.map((b) => aCentavos(b.monto)),
      reembolsosCentavos: susReembolsos.map((r) => aCentavos(r.monto)),
    });
  const cuenta = calcular(pedidos, bonos, reembolsos);
  const hastaElCorte = ({ dia }) => dia <= corte.hasta;
  const alCorte = calcular(pedidos.filter(hastaElCorte), bonos.filter(hastaElCorte), reembolsos.filter(hastaElCorte));
  return {
    cuenta: { ...cuenta, porPagarCentavos: porPagarEnCorte(alCorte.pendienteCentavos, cuenta.pendienteCentavos) },
    entregas,
    pagos: pagos.slice(0, MAX_MOVIMIENTOS).map(presentarPago),
    bonos: bonos.slice(0, MAX_MOVIMIENTOS).map(presentarBono),
    cancelaciones: pedidos.filter((p) => p.porResolver || p.causaCancelacion !== null).slice(0, MAX_MOVIMIENTOS).map(presentarCancelacion),
    reembolsos: reembolsos.slice(0, MAX_MOVIMIENTOS).map(presentarReembolso),
    corte: presentarCorte(corte),
  };
}

module.exports = { leerCuenta, corteVigente, presentarCorte, presentarPago };
