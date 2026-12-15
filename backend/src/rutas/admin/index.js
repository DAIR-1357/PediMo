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
const { registrarChatAdmin } = require("./chat");
const { registrarFacturas } = require("./facturas");
const { registrarFotos } = require("./fotos");
const { registrarTarifas } = require("./tarifas");
const { registrarPedidos } = require("./pedidos");
const { registrarClientes } = require("./clientes");
const { registrarParametros } = require("./parametros");
const { registrarCupones } = require("./cupones");
const { registrarCortes } = require("./cortes");
const { registrarReclamos } = require("./reclamos");
const { registrarCierresAdmin } = require("../../cierreCuentas");
const { registrarRevisionesAdmin } = require("../../revisiones");
const { registrarSeguroAdmin } = require("../../seguro");
const { registrarCuentas } = require("./cuentas");
const { registrarDepositosAdmin } = require("./depositos");
const { registrarReportes } = require("./reportes");
const { registrarSoporteAdmin } = require("./soporte");
const { registrarContactoAdmin } = require("./contacto");
const { registrarCalificacionesAdmin } = require("./calificaciones");

function crearRutasAdmin(prisma, { ahora, reparto, tiempoReal, pagos = null, enviarAviso = null, avisarCuenta }) {
  const router = express.Router();
  router.use(identificarAdministrador(prisma, { ahora }));

  router.get("/eventos", (req, res) => tiempoReal.conectar(res, ["admin"]));

  registrarRestaurantes(router, prisma, { ahora, enviarAviso, avisarCuenta });
  registrarRepartidores(router, prisma, { ahora });
  registrarActivaciones(router, prisma, { ahora });
  registrarSolicitudes(router, prisma, { ahora });
  registrarRevisionesAdmin(router, prisma, { ahora, enviarAviso, avisarCuenta });
  registrarCierresAdmin(router, prisma, { ahora });
  registrarFotos(router, prisma);
  registrarChatAdmin(router, prisma);
  registrarTarifas(router, prisma, { ahora });
  registrarPedidos(router, prisma, { ahora, reparto, tiempoReal, pagos, enviarAviso, avisarCuenta });
  registrarClientes(router, prisma);
  registrarParametros(router, prisma, { ahora });
  registrarCupones(router, prisma, { ahora });
  registrarCortes(router, prisma, { ahora });
  registrarFacturas(router, prisma, { ahora, enviarAviso, avisarCuenta });
  registrarReclamos(router, prisma, { ahora });
  registrarCuentas(router, prisma, { ahora });
  registrarDepositosAdmin(router, prisma, { ahora, enviarAviso, avisarCuenta });
  registrarSeguroAdmin(router, prisma, { ahora });
  registrarReportes(router, prisma);
  registrarSoporteAdmin(router, prisma, { ahora, enviarAviso, avisarCuenta, pagos });
  registrarContactoAdmin(router, prisma, { ahora });
  registrarCalificacionesAdmin(router, prisma);

  // Errores de entrada con mensaje en español. El resto lo maneja la app (500 sin detalles).
  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message, ...error.datos });
    if (error instanceof ErrorConfiguracion) return res.status(409).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasAdmin };
