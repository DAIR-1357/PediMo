// Crear la cuenta de quien quiere unirse: /api/registro. Teléfono, código por WhatsApp y contraseña.

const express = require("express");
const { ErrorEntrada, leerOrigen, leerTelefono } = require("../entrada");
const { crearCuenta, crearCuentaCliente, enviarCodigo, verificarCodigo } = require("../verificacion");

/** @param enviar lo que devuelve crearEnvioCodigo(); null: el registro está cerrado */
function crearRutasRegistro(prisma, { ahora, enviar }) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!enviar) throw new ErrorEntrada("Por ahora el registro está cerrado", 503);
    next();
  });

  router.post("/codigo", async (req, res) => {
    await enviarCodigo(prisma, leerTelefono(req.body?.telefono), { enviar, ahora: ahora() });
    res.status(202).json({ ok: true });
  });

  router.post("/verificar", async (req, res) => {
    const telefono = leerTelefono(req.body?.telefono);
    // para: "cliente" verifica para la app del cliente; recuperada dice si ya tenía cuenta de cliente.
    const { para } = req.body;
    if (para !== undefined && para !== "cliente") throw new ErrorEntrada("para solo puede ser cliente");
    res.json({ ok: true, ...(await verificarCodigo(prisma, telefono, req.body.codigo, ahora(), { paraCliente: para === "cliente" })) });
  });

  router.post("/cuenta", async (req, res) => {
    const { registro, contrasena, origen } = req.body ?? {};
    res.status(201).json({ ok: true, ...(await crearCuenta(prisma, { registro, contrasena, origen: leerOrigen(origen) }, ahora())) });
  });

  // Cuenta de cliente: entra de inmediato, sin solicitud. nombre solo se pide si la cuenta es nueva.
  router.post("/cliente", async (req, res) => {
    const { registro, contrasena, nombre, origen } = req.body ?? {};
    const sesion = await crearCuentaCliente(prisma, { registro, contrasena, nombre, origen: leerOrigen(origen) }, ahora());
    res.status(201).json({ ok: true, ...sesion });
  });

  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasRegistro };
