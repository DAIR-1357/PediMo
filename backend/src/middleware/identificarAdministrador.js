// Identifica al administrador con el encabezado X-Admin-Token.
// TEMPORAL, SOLO DESARROLLO: en producción nunca se acepta. REEMPLAZAR ANTES DEL PILOTO por inicio de sesión.

const crypto = require("node:crypto");
const { leerEntorno } = require("../entorno");

const resumen = (texto) => crypto.createHash("sha256").update(texto).digest();

function identificarAdministrador(req, res, next) {
  const { tokenAdmin } = leerEntorno();
  const recibido = req.get("x-admin-token");
  // Se comparan los resúmenes: tiempo constante y sin revelar el largo del token.
  if (tokenAdmin === null || !recibido || !crypto.timingSafeEqual(resumen(recibido), resumen(tokenAdmin))) {
    return res.status(401).json({ ok: false, error: "Acceso de administrador no autorizado" });
  }
  res.set("Cache-Control", "no-store");
  next();
}

module.exports = { identificarAdministrador };
