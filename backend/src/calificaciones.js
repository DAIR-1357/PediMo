// Consultas de las calificaciones: el promedio público de los negocios y el detalle que ve el administrador.

const { resumenPublico, resumir } = require("./calculos/calificacion");

const MAX_LISTA = 50;

/** @returns Map de restauranteId a { promedio, cantidad }; solo los que ya tienen suficientes */
async function promediosPublicos(prisma, restauranteIds) {
  const filas = await prisma.calificacion.groupBy({
    by: ["restauranteId"],
    where: { restauranteId: { in: restauranteIds } },
    _avg: { negocio: true },
    _count: { negocio: true },
  });
  return new Map(
    filas.map((f) => [f.restauranteId, resumenPublico(resumir(f._avg.negocio, f._count.negocio))]).filter(([, resumen]) => resumen !== null)
  );
}

/**
 * Para el administrador, sin mínimo.
 * @param dueno { restauranteId } o { repartidorId }
 * @returns { resumen, recientes } resumen: null si nadie ha calificado
 */
async function calificacionesDe(prisma, dueno) {
  const campo = dueno.repartidorId === undefined ? "negocio" : "entrega";
  const [total, recientes] = await Promise.all([
    prisma.calificacion.aggregate({ where: dueno, _avg: { [campo]: true }, _count: { [campo]: true } }),
    prisma.calificacion.findMany({ where: dueno, orderBy: { id: "desc" }, take: MAX_LISTA }),
  ]);
  return {
    resumen: resumir(total._avg[campo], total._count[campo]),
    recientes: recientes.map((c) => ({
      pedidoId: c.pedidoId,
      negocio: c.negocio,
      entrega: c.entrega,
      comentario: c.comentario,
      creadaEn: c.creadaEn.toISOString(),
    })),
  };
}

module.exports = { promediosPublicos, calificacionesDe };
