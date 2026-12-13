// Lee "Authorization: Bearer <token>". Lo comparten los tres middleware de identificación.

const { buscarCredencial } = require("../sesiones");

/** Devuelve el token, o null si falta el encabezado o está mal formado. */
function leerToken(req) {
  return /^Bearer ([\w-]{43})$/i.exec(req.get("authorization") ?? "")?.[1] ?? null;
}

/**
 * @param rol uno o una lista
 * Devuelve la credencial si la sesión vale y es del rol pedido. Si no, responde 401 (sesión inválida o vencida)
 * o 403 (sesión válida de otro rol) y devuelve null.
 */
async function exigirSesion(prisma, req, res, rol, ahora) {
  const token = leerToken(req);
  const credencial = token && (await buscarCredencial(prisma, token, ahora));
  if (!credencial) {
    res.status(401).json({ ok: false, error: "Tu sesión no es válida o ya venció. Vuelve a entrar" });
    return null;
  }
  if (![].concat(rol).includes(credencial.rol)) {
    res.status(403).json({ ok: false, error: "Tu sesión no tiene permiso para esto" });
    return null;
  }
  return credencial;
}

module.exports = { leerToken, exigirSesion };
