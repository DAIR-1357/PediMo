// Identifica al repartidor con su sesión (Authorization: Bearer) y lo deja en req.repartidor.
// El origen de la sesión queda en req.origenSesion.

const { CAMPOS_VIGENCIA } = require("../documentos");
const { exigirSesion } = require("./leerSesion");

function identificarRepartidor(prisma, { ahora }) {
  // Express 5 pasa a next los errores de un middleware async.
  return async function (req, res, next) {
    const credencial = await exigirSesion(prisma, req, res, "REPARTIDOR", ahora());
    if (!credencial) return; // ya se respondió

    const repartidor = await prisma.repartidor.findUnique({
      where: { id: credencial.repartidorId },
      select: { id: true, nombre: true, estado: true, perfilPendiente: true, disponibleHasta: true, aceptaAutomatico: true, ...CAMPOS_VIGENCIA },
    });
    if (repartidor?.estado !== "ACTIVO") {
      return res.status(403).json({ ok: false, error: "Repartidor suspendido o dado de baja" });
    }

    req.repartidor = repartidor;
    req.origenSesion = credencial.origen;
    next();
  };
}

module.exports = { identificarRepartidor };
