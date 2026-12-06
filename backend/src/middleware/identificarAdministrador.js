// Identifica al administrador con su sesión (Authorization: Bearer).
// TEMPORAL, SOLO DESARROLLO, si no llega Authorization: encabezado X-Admin-Token.
// En producción el encabezado nunca se acepta. RETIRAR cuando el panel use la sesión.

const crypto = require("node:crypto");
const { leerEntorno } = require("../entorno");
const { exigirSesion } = require("./leerSesion");

const resumen = (texto) => crypto.createHash("sha256").update(texto).digest();

function tokenTemporalValido(req) {
  const { tokenAdmin } = leerEntorno();
  const recibido = req.get("x-admin-token");
  // Se comparan los resúmenes: tiempo constante y sin revelar el largo del token.
  return tokenAdmin !== null && Boolean(recibido) && crypto.timingSafeEqual(resumen(recibido), resumen(tokenAdmin));
}

function identificarAdministrador(prisma, { ahora }) {
  // Express 5 pasa a next los errores de un middleware async.
  return async function (req, res, next) {
    if (req.get("authorization") !== undefined) {
      if (!(await exigirSesion(prisma, req, res, "ADMINISTRADOR", ahora()))) return; // ya se respondió
    } else if (!tokenTemporalValido(req)) {
      return res.status(401).json({ ok: false, error: "Acceso de administrador no autorizado" });
    }
    res.set("Cache-Control", "no-store");
    next();
  };
}

module.exports = { identificarAdministrador };
