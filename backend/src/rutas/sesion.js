// Inicio y cierre de sesión: /api/sesion

const express = require("express");
const { iniciarSesion } = require("../credenciales");
const { ErrorEntrada, leerId } = require("../entrada");
const { leerToken } = require("../middleware/leerSesion");
const { cerrarSesion } = require("../sesiones");

const LARGO_MAXIMO = 200;

function leerSecreto(valor) {
  if (typeof valor !== "string" || valor === "") throw new ErrorEntrada("Falta el PIN o la contraseña");
  if (valor.length > LARGO_MAXIMO) throw new ErrorEntrada("El PIN o la contraseña es muy largo");
  return valor;
}

function leerDueno({ rol, id }) {
  if (rol === "REPARTIDOR") return { rol, repartidorId: leerId(id, "del repartidor") };
  if (rol === "RESTAURANTE") return { rol, restauranteId: leerId(id, "del restaurante") };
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

  // El administrador es uno solo: no lleva id.
  router.post("/admin", async (req, res) => {
    const secreto = leerSecreto(req.body?.secreto);
    res.json({ ok: true, ...(await iniciarSesion(prisma, { rol: "ADMINISTRADOR" }, secreto, ahora())) });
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
