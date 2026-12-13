// Identifica al restaurante con su sesión (Authorization: Bearer) y lo deja en req.restaurante.

const { exigirSesion } = require("./leerSesion");

function identificarRestaurante(prisma, { ahora }) {
  // Express 5 pasa a next los errores de un middleware async.
  return async function (req, res, next) {
    const credencial = await exigirSesion(prisma, req, res, "RESTAURANTE", ahora());
    if (!credencial) return; // ya se respondió

    const restaurante = await prisma.restaurante.findUnique({
      where: { id: credencial.restauranteId },
      select: { id: true, nombre: true, estado: true, comisionPorcentaje: true },
    });
    if (restaurante?.estado !== "ACTIVO") {
      return res.status(403).json({ ok: false, error: "Negocio suspendido o dado de baja" });
    }

    req.restaurante = restaurante;
    req.origenSesion = credencial.origen;
    next();
  };
}

module.exports = { identificarRestaurante };
