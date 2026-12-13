// Dónde y cuándo hay pedidos: GET /api/repartidor/demanda. Sin cantidades ni datos de nadie.

const { calcularHoras, nivelNegocio } = require("../calculos/demanda");
const { momentoMexico } = require("../horario");
const { exigirPerfil } = require("./perfilRepartidor");

const HORA_MS = 60 * 60_000;
const SEMANAS = 4;
const CADUCIDAD_MS = 5 * 60_000; // la misma respuesta para todos

/** Los que un repartidor pudo llevar, desde un momento. Los que nadie aceptó no son demanda para él. */
const ofrecidosDesde = (desde) => ({
  tipoEntrega: "ENVIO", creadoEn: { gte: desde }, estado: { notIn: ["PAGO_PENDIENTE", "POR_CONFIRMAR", "RECHAZADO"] },
  OR: [{ origen: "NEGOCIO" }, { aceptadoEn: { not: null } }],
});

async function leerDemanda(prisma, ahora) {
  const [pedidos, recientes] = await Promise.all([
    prisma.pedido.findMany({
      where: ofrecidosDesde(new Date(ahora.getTime() - SEMANAS * 7 * 24 * HORA_MS)),
      select: { creadoEn: true, aceptadoEn: true, ofrecidoEn: true },
    }),
    prisma.pedido.groupBy({ by: ["restauranteId"], where: ofrecidosDesde(new Date(ahora.getTime() - HORA_MS)), _count: { _all: true } }),
  ]);
  const negocios = await prisma.restaurante.findMany({
    where: { id: { in: recientes.map((r) => r.restauranteId) }, estado: "ACTIVO", latitud: { not: null }, longitud: { not: null } },
    select: { id: true, nombre: true, latitud: true, longitud: true },
    orderBy: { nombre: "asc" },
  });
  const cuantos = new Map(recientes.map((r) => [r.restauranteId, r._count._all]));
  return {
    dias: calcularHoras(
      pedidos.map((p) => {
        const { dia, minuto } = momentoMexico(p.ofrecidoEn ?? p.aceptadoEn ?? p.creadoEn);
        return { dia, hora: Math.floor(minuto / 60) };
      })
    ),
    negocios: negocios.map((n) => ({ id: n.id, nombre: n.nombre, nivel: nivelNegocio(cuantos.get(n.id)), ubicacion: { latitud: Number(n.latitud), longitud: Number(n.longitud) } })),
  };
}

function registrarDemanda(router, prisma, { ahora }) {
  let guardada = null; // { en, datos }
  router.get("/demanda", exigirPerfil, async (req, res) => {
    const instante = ahora();
    if (guardada === null || Math.abs(instante - guardada.en) >= CADUCIDAD_MS) guardada = { en: instante, datos: await leerDemanda(prisma, instante) };
    res.json({ ok: true, hoy: momentoMexico(instante).dia, ...guardada.datos });
  });
}

module.exports = { registrarDemanda };
