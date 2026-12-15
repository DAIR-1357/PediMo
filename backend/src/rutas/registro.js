// Crear la cuenta, o una contraseña nueva: /api/registro. Correo, código y contraseña. Con Google no se pasa por aquí (sesion.js).

const express = require("express");
const { ErrorEntrada, leerCorreo, leerOrigen } = require("../entrada");
const { crearLimiteCodigos } = require("../limiteIp");
const { deCorreo } = require("../codigos");
const { crearCuenta, verificarCorreo } = require("../verificacion");

/**
 * @param enviar lo que devuelve crearEnvioCorreo(); null: solo se puede entrar con Google
 * @param limite códigos por IP en una hora. limiteDia: en 24 horas
 */
function crearRutasRegistro(prisma, { ahora, enviar, limite, limiteDia }) {
  const router = express.Router();
  const contarCodigo = crearLimiteCodigos(limite, limiteDia, ahora);

  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!enviar) throw new ErrorEntrada("Por ahora no podemos enviar códigos por correo. Intenta más tarde", 503);
    next();
  });

  router.post("/codigo", async (req, res) => {
    const correo = leerCorreo(req.body?.correo);
    contarCodigo(req.ip);
    await deCorreo.enviar(prisma, correo, { enviar, ahora: ahora() });
    res.status(202).json({ ok: true });
  });

  router.post("/verificar", async (req, res) => {
    const correo = leerCorreo(req.body?.correo);
    // para: "cliente" verifica para la app del cliente; recuperada dice si ya tenía cuenta de cliente. Sin él, de trabajo.
    const { para } = req.body;
    if (para !== undefined && para !== "cliente") throw new ErrorEntrada("para solo puede ser cliente");
    res.json({ ok: true, ...(await verificarCorreo(prisma, correo, req.body.codigo, para === "cliente" ? "CLIENTE" : "TRABAJO", ahora())) });
  });

  // De trabajo: nueva es de solicitante. Si ya existía, entra con el rol que tenga.
  router.post("/cuenta", async (req, res) => {
    const { registro, contrasena, origen } = req.body ?? {};
    res.status(201).json({ ok: true, ...(await crearCuenta(prisma, { registro, contrasena, origen: leerOrigen(origen) }, "TRABAJO", ahora())) });
  });

  // Cuenta de cliente: entra de inmediato, sin solicitud. nombre solo se pide si la cuenta es nueva.
  router.post("/cliente", async (req, res) => {
    const { registro, contrasena, nombre, origen } = req.body ?? {};
    const sesion = await crearCuenta(prisma, { registro, contrasena, nombre, origen: leerOrigen(origen) }, "CLIENTE", ahora());
    res.status(201).json({ ok: true, ...sesion });
  });

  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasRegistro };
