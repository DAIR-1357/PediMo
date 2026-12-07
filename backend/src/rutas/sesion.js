// Inicio y cierre de sesión, y creación de la contraseña: /api/sesion

const express = require("express");
const { activar, iniciarSesion } = require("../credenciales");
const { ErrorEntrada, leerId, leerTelefono } = require("../entrada");
const { leerToken } = require("../middleware/leerSesion");
const { cerrarSesion } = require("../sesiones");

const LARGO_MAXIMO = 200;

function leerSecreto(valor) {
  if (typeof valor !== "string" || valor === "") throw new ErrorEntrada("Falta la contraseña");
  if (valor.length > LARGO_MAXIMO) throw new ErrorEntrada("La contraseña es muy larga");
  return valor;
}

/** Con teléfono se entra; el rol lo dice la credencial. Con rol e id se renueva una sesión vencida. */
function leerDueno({ telefono, rol, id }) {
  if (rol === undefined) return { telefonoAcceso: leerTelefono(telefono) };
  if (rol === "REPARTIDOR") return { rol, repartidorId: leerId(id, "del repartidor") };
  if (rol === "RESTAURANTE") return { rol, restauranteId: leerId(id, "del negocio") };
  throw new ErrorEntrada("rol debe ser REPARTIDOR o RESTAURANTE");
}

function crearRutasSesion(prisma, { ahora }) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.post("/", async (req, res) => {
    const cuerpo = req.body ?? {};
    const dueno = leerDueno(cuerpo);
    res.json({ ok: true, ...(await iniciarSesion(prisma, dueno, leerSecreto(cuerpo.secreto), ahora())) });
  });

  // Con el enlace que envió el administrador. Después se entra de la forma normal.
  router.post("/activar", async (req, res) => {
    const { token, contrasena } = req.body ?? {};
    res.json({ ok: true, telefono: await activar(prisma, token, contrasena, ahora()) });
  });

  // Repetirlo, o cerrar una sesión ya vencida, no es un error.
  router.delete("/", async (req, res) => {
    const token = leerToken(req);
    if (!token) throw new ErrorEntrada("Falta la sesión que se va a cerrar", 401);
    await cerrarSesion(prisma, token);
    res.json({ ok: true });
  });

  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasSesion };
