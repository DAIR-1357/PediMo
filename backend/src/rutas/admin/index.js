// Rutas del panel de administrador: /api/admin/...
// Los manejadores son async sin try/catch: Express 5 pasa sus errores a next.

const express = require("express");
const { identificarAdministrador } = require("../../middleware/identificarAdministrador");
const { ErrorEntrada } = require("../../entrada");
const { ErrorConfiguracion } = require("../../configuracion");
const { registrarRestaurantes } = require("./restaurantes");
const { registrarRepartidores } = require("./repartidores");
const { registrarActivaciones } = require("./activaciones");
const { registrarSolicitudes } = require("./solicitudes");
const { registrarFotos } = require("./fotos");
const { registrarTarifas } = require("./tarifas");
const { registrarPedidos } = require("./pedidos");
const { registrarCortes } = require("./cortes");
const { registrarReclamos } = require("./reclamos");
const { registrarCuentas } = require("./cuentas");
const { registrarReportes } = require("./reportes");

function crearRutasAdmin(prisma, { ahora }) {
  const router = express.Router();
  router.use(identificarAdministrador(prisma, { ahora }));

  registrarRestaurantes(router, prisma);
  registrarRepartidores(router, prisma, { ahora });
  registrarActivaciones(router, prisma, { ahora });
  registrarSolicitudes(router, prisma, { ahora });
  registrarFotos(router, prisma);
  registrarTarifas(router, prisma, { ahora });
  registrarPedidos(router, prisma);
  registrarCortes(router, prisma, { ahora });
  registrarReclamos(router, prisma, { ahora });
  registrarCuentas(router, prisma, { ahora });
  registrarReportes(router, prisma);

  // Errores de entrada con mensaje en español. El resto lo maneja la app (500 sin detalles).
  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message, ...error.datos });
    if (error instanceof ErrorConfiguracion) return res.status(409).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasAdmin };
