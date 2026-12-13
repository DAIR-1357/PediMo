// Qué entra en el corte de cada semana. Lo usan el administrador (para generarlo) y el restaurante (para ver el estimado).
// Cada pedido entregado y cada reclamo aprobado toca a una sola semana: la suya o, si ya pasó el último corte, la siguiente.

const { resumirPedidos, aplicarDescuentos, sumarComidaTarjeta } = require("./calculos/corte");
const { aCentavos } = require("./calculos/dinero");
const { CAMPOS_COBRO, montosCobrados } = require("./desistir");
const { DIAS_PLAZO, sumarDias, lunesDe, lunesDelDia, semanaDeCobro } = require("./semana");
const { fechaISO } = require("./entrada");

const CAMPOS_PEDIDO = {
  ...CAMPOS_COBRO, id: true, dia: true, estado: true, metodoPago: true, porResolver: true,
};
/** Los mismos que negocioCobra() en calculos/cancelacion.js. */
const COBRABLES = { OR: [{ estado: "ENTREGADO" }, { porResolver: true }, { causaCancelacion: { not: null } }] };

/** Pedido en el formato de calculos/corte.js. */
function paraResumen(p) {
  const { montoComidaCentavos, comisionCentavos } = montosCobrados(p);
  return {
    id: p.id,
    estado: p.estado,
    montoComidaCentavos,
    comisionCentavos,
    pagadoConTarjeta: p.metodoPago === "TARJETA",
    porResolver: p.porResolver,
    causaCancelacion: p.causaCancelacion,
  };
}

/** Montos de un corte guardado. Nunca se recalculan con los pedidos. */
function montosGuardados(corte) {
  const descuentosCentavos = aCentavos(corte.descuentos);
  const saldoAnteriorCentavos = aCentavos(corte.saldoAnterior);
  return {
    ...aplicarDescuentos(aCentavos(corte.comisionTotal), descuentosCentavos + saldoAnteriorCentavos, aCentavos(corte.comidaTarjeta)),
    descuentosCentavos, // solo reclamos; el saldo va aparte
    saldoAnteriorCentavos,
  };
}

/**
 * Lo que tocaría cobrar en una semana sin corte. Para generarlo, llamar dentro de una transacción
 * con la fila del restaurante bloqueada.
 * @returns {{ ultimo: Date|null, anteriorPendiente: Date|null, pedidos: object[], reclamos: object[], montos: object }}
 *   ultimo: lunes del último corte. anteriorPendiente: lunes de la primera semana anterior que falta cortar.
 */
async function calcularSemana(cliente, restauranteId, lunes) {
  const ultimoCorte = await cliente.corte.findFirst({ where: { restauranteId }, orderBy: { periodoInicio: "desc" } });
  const pedidos = await cliente.pedido.findMany({
    where: { restauranteId, corteId: null, ...COBRABLES },
    select: CAMPOS_PEDIDO,
    orderBy: { id: "asc" },
  });
  const reclamos = await cliente.reclamo.findMany({
    where: { estado: "APROBADO", corteId: null, pedido: { restauranteId } },
    select: { id: true, montoDescontar: true, creadoEn: true },
    orderBy: { id: "asc" },
  });

  const ultimo = ultimoCorte?.periodoInicio ?? null;
  const semanaPedido = (p) => semanaDeCobro(lunesDelDia(p.dia), ultimo).getTime();
  const semanaReclamo = (r) => semanaDeCobro(lunesDe(r.creadoEn), ultimo).getTime();
  const semana = lunes.getTime();
  const anteriores = [...pedidos.map(semanaPedido), ...reclamos.map(semanaReclamo)].filter((s) => s < semana);
  const anteriorPendiente = anteriores.length > 0 ? new Date(Math.min(...anteriores)) : null;

  // El saldo lo usa el primer corte que siga: si falta uno anterior, le toca a ese.
  const usaSaldo = ultimoCorte !== null && semana > ultimo.getTime() && anteriorPendiente === null;
  const saldoAnteriorCentavos = usaSaldo ? montosGuardados(ultimoCorte).saldoAFavorCentavos : 0;

  const pedidosSemana = pedidos.filter((p) => semanaPedido(p) === semana);
  const reclamosSemana = reclamos.filter((r) => semanaReclamo(r) === semana);
  const descuentosCentavos = reclamosSemana.reduce((total, r) => total + aCentavos(r.montoDescontar), 0);
  const resumibles = pedidosSemana.map(paraResumen);
  const { entregados } = resumirPedidos(resumibles);
  return {
    ultimo,
    anteriorPendiente,
    pedidos: pedidosSemana,
    reclamos: reclamosSemana,
    montos: {
      ...aplicarDescuentos(entregados.comisionCentavos, descuentosCentavos + saldoAnteriorCentavos, sumarComidaTarjeta(resumibles)),
      descuentosCentavos,
      saldoAnteriorCentavos,
    },
  };
}

/**
 * Corte de una semana para mostrarlo: el guardado o, si no existe, un estimado que no se guarda.
 * `entregados` son los pedidos que cobra ese corte; `enCurso` y `cancelados`, los registrados en esa semana.
 */
async function consultarCorte(prisma, restauranteId, lunes) {
  const fin = sumarDias(lunes, 6);
  const corte = await prisma.corte.findUnique({
    where: { restauranteId_periodoInicio: { restauranteId, periodoInicio: lunes } },
    include: { pedidos: { select: CAMPOS_PEDIDO } },
  });
  const calculo = corte ? null : await calcularSemana(prisma, restauranteId, lunes);
  const otros = await prisma.pedido.findMany({
    where: { restauranteId, dia: { gte: lunes, lte: fin }, NOT: COBRABLES },
    select: CAMPOS_PEDIDO,
  });
  const cobrados = corte ? corte.pedidos : calculo.pedidos;
  return {
    corte,
    calculo,
    datos: {
      estimado: corte === null,
      estado: corte?.estado ?? null,
      fechaPago: corte?.fechaPago?.toISOString() ?? null,
      periodoInicio: fechaISO(lunes),
      periodoFin: fechaISO(fin),
      plazoPago: fechaISO(sumarDias(fin, DIAS_PLAZO)),
      ...resumirPedidos([...cobrados, ...otros].map(paraResumen)),
      ...(corte ? montosGuardados(corte) : calculo.montos),
    },
  };
}

module.exports = { CAMPOS_PEDIDO, COBRABLES, paraResumen, consultarCorte };
