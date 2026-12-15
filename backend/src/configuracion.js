// Carga la configuración vigente (tablas Tarifa y Parametros) en el formato que usan los cálculos.

class ErrorConfiguracion extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = "ErrorConfiguracion";
  }
}

function filtroVigencia(fecha) {
  return {
    vigenteDesde: { lte: fecha },
    OR: [{ vigenteHasta: null }, { vigenteHasta: { gt: fecha } }],
  };
}

/** Primer instante de un día en hora de México, que no cambia de horario. */
const inicioDelDia = (dia) => new Date(dia.getTime() + 6 * 60 * 60 * 1000);

/** Los parámetros de ese instante, o null si todavía no había. */
const leerVigentes = (cliente, instante) => cliente.parametros.findFirst({ where: filtroVigencia(instante), orderBy: { vigenteDesde: "desc" } });

/**
 * Lee tarifas y parámetros vigentes a la fecha indicada.
 * @returns {Promise<{ tramos: {hastaKm, tarifaCliente}[], comisionRestaurantePorcentaje,
 *                     comisionEnvioPorcentaje, pagoMinimo }>} valores como Prisma Decimal. Además, los de la app
 * @throws {ErrorConfiguracion} si no hay tarifas o parámetros vigentes
 */
async function cargarParametros(prisma, fecha = new Date()) {
  if (!prisma) throw new TypeError("Falta el cliente de Prisma");

  const [tarifas, parametros] = await Promise.all([
    prisma.tarifa.findMany({
      where: filtroVigencia(fecha),
      orderBy: { hastaKm: "asc" },
      select: { hastaKm: true, tarifaCliente: true },
    }),
    leerVigentes(prisma, fecha),
  ]);

  const faltantes = [];
  if (!tarifas || tarifas.length === 0) faltantes.push("tarifas vigentes (tabla tarifas)");
  if (!parametros) faltantes.push("parámetros vigentes (tabla parametros)");
  if (faltantes.length > 0) {
    throw new ErrorConfiguracion(`Falta configuración: ${faltantes.join(" y ")}. Ejecuta npm run seed.`);
  }

  return {
    tramos: tarifas.map((t) => ({ hastaKm: t.hastaKm, tarifaCliente: t.tarifaCliente })),
    comisionRestaurantePorcentaje: parametros.comisionRestauranteDefault,
    comisionEnvioPorcentaje: parametros.comisionEnvioPorcentaje,
    pagoMinimo: parametros.pagoMinimoRepartidor,
    // Solo para los pedidos de la app.
    factorRuta: parametros.factorRuta,
    minutosRespuestaNegocio: parametros.minutosRespuestaNegocio,
    minutosSinRepartidor: parametros.minutosSinRepartidor,
    pedidosParaConfianza: parametros.pedidosParaConfianza,
    topeEfectivoNuevo: parametros.topeEfectivoNuevo,
    cuotaServicio: parametros.cuotaServicio,
    cargoPrioridad: parametros.cargoPrioridad,
    cargoCancelacionPorcentaje: parametros.cargoCancelacionPorcentaje,
    compensacionPorcentaje: parametros.compensacionPorcentaje,
    minutosEsperaCliente: parametros.minutosEsperaCliente,
    minutosSinRecoger: parametros.minutosSinRecoger,
    minutosSinEntregar: parametros.minutosSinEntregar,
    topeDeudaRepartidor: parametros.topeDeudaRepartidor,
    ventaAlcohol: parametros.ventaAlcohol,
  };
}

module.exports = { cargarParametros, filtroVigencia, inicioDelDia, leerVigentes, ErrorConfiguracion };
