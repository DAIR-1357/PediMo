// Teléfono de una cuenta que ya entró: /api/telefono, con sesión de cliente o de solicitante. Código por WhatsApp.
// El cliente lo necesita para pedir (el repartidor le llama) y el solicitante para enviar su solicitud.

const express = require("express");
const { deTelefono } = require("../codigos");
const { ErrorEntrada, leerTelefono } = require("../entrada");
const { crearLimiteCodigos } = require("../limiteIp");
const { exigirSesion } = require("../middleware/leerSesion");
const { verificarTelefono } = require("../verificacion");

/**
 * @param enviar lo que devuelve crearEnvioCodigo(); null: no se puede verificar ningún teléfono
 * @param limite códigos por IP en una hora. limiteDia: en 24 horas
 */
function crearRutasTelefono(prisma, { ahora, enviar, limite, limiteDia }) {
  const router = express.Router();
  const contarCodigo = crearLimiteCodigos(limite, limiteDia, ahora);

  router.use(async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const credencial = await exigirSesion(prisma, req, res, ["CLIENTE", "SOLICITANTE"], ahora());
    if (!credencial) return; // ya se respondió
    if (!enviar) throw new ErrorEntrada("Por ahora no podemos verificar teléfonos. Intenta más tarde", 503);
    req.credencialId = credencial.id;
    next();
  });

  router.post("/codigo", async (req, res) => {
    const telefono = leerTelefono(req.body?.telefono);
    contarCodigo(req.ip);
    await deTelefono.enviar(prisma, telefono, { enviar, ahora: ahora() });
    res.status(202).json({ ok: true });
  });

  router.post("/verificar", async (req, res) => {
    const telefono = leerTelefono(req.body?.telefono);
    await verificarTelefono(prisma, req.credencialId, telefono, req.body.codigo, ahora());
    res.json({ ok: true, telefono });
  });

  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasTelefono };
