// Identifica al administrador con su sesión (Authorization: Bearer).

const { exigirSesion } = require("./leerSesion");

function identificarAdministrador(prisma, { ahora }) {
  // Express 5 pasa a next los errores de un middleware async.
  return async function (req, res, next) {
    if (!(await exigirSesion(prisma, req, res, "ADMINISTRADOR", ahora()))) return; // ya se respondió
    res.set("Cache-Control", "no-store");
    next();
  };
}

module.exports = { identificarAdministrador };
