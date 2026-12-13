// Calificaciones de un negocio o un repartidor, con los comentarios. Solo las ve el administrador.

const { leerId } = require("../../entrada");
const { calificacionesDe } = require("../../calificaciones");

function registrarCalificacionesAdmin(router, prisma) {
  router.get("/restaurantes/:id/calificaciones", async (req, res) => {
    res.json({ ok: true, ...(await calificacionesDe(prisma, { restauranteId: leerId(req.params.id, "del negocio") })) });
  });
  router.get("/repartidores/:id/calificaciones", async (req, res) => {
    res.json({ ok: true, ...(await calificacionesDe(prisma, { repartidorId: leerId(req.params.id, "del repartidor") })) });
  });
}

module.exports = { registrarCalificacionesAdmin };
