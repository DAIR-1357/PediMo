// Consultas de las calificaciones: el promedio público de los negocios y el detalle que ve el administrador.

const { resumenPublico, resumir } = require("./calculos/calificacion");
const { fechaISO } = require("./entrada");
const { diaMexico } = require("./semana");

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

/**
 * Lo que lee el negocio: sin nombre, pedido ni día exacto, para que no sepa quién fue. Con pocas calificaciones
 * sería fácil adivinarlo: hasta tener las del promedio público, no ve ninguna.
 * @returns { resumen: {promedio, cantidad}|null, comentarios: [{ estrellas, comentario, mes: "AAAA-MM" }] }
 */
async function opinionesDelNegocio(prisma, restauranteId) {
  const resumen = (await promediosPublicos(prisma, [restauranteId])).get(restauranteId) ?? null;
  if (resumen === null) return { resumen, comentarios: [] };
  const filas = await prisma.calificacion.findMany({
    where: { restauranteId, comentarioVisible: true, comentario: { not: null } },
    orderBy: { id: "desc" },
    take: MAX_LISTA,
    select: { negocio: true, comentario: true, creadaEn: true },
  });
  const comentarios = filas.map((c) => ({ estrellas: c.negocio, comentario: c.comentario, mes: fechaISO(diaMexico(c.creadaEn)).slice(0, 7) }));
  // Dentro del mes, por texto: el orden en que llegaron también diría de qué pedido son.
  comentarios.sort((a, b) => b.mes.localeCompare(a.mes) || b.estrellas - a.estrellas || a.comentario.localeCompare(b.comentario, "es"));
  return { resumen, comentarios };
}

module.exports = { promediosPublicos, calificacionesDe, opinionesDelNegocio };
