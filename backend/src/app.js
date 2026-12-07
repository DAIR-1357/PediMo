// Construye la app de Express con el cliente de Prisma que se le pase (desarrollo o pruebas).

const express = require("express");
const cors = require("cors");
const { crearRutasAdmin } = require("./rutas/admin");
const { crearRutasRepartidor } = require("./rutas/repartidor");
const { crearRutasRestaurante } = require("./rutas/restaurante");
const { crearRutasSesion } = require("./rutas/sesion");
const { crearRutasSolicitudes } = require("./rutas/solicitudes");

/** ahora: reloj del servidor; las pruebas pasan uno fijo. */
function crearApp(prisma, { ahora = () => new Date() } = {}) {
  const app = express();

  app.use(cors());
  // Estas rutas reciben fotos: hasta 5 de 500 KB en base64. Las demás conservan el límite normal.
  app.use(["/api/solicitudes", "/api/repartidor/perfil"], express.json({ limit: "4mb" }));
  app.use(express.json());

  app.get("/api/health", async (req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, db: "conectada" });
    } catch (error) {
      res.status(500).json({ ok: false, error: "No se pudo conectar a la base de datos" });
    }
  });

  app.use("/api/sesion", crearRutasSesion(prisma, { ahora }));
  app.use("/api/solicitudes", crearRutasSolicitudes(prisma, { ahora }));
  app.use("/api/repartidor", crearRutasRepartidor(prisma, { ahora }));
  app.use("/api/restaurante", crearRutasRestaurante(prisma, { ahora }));
  app.use("/api/admin", crearRutasAdmin(prisma, { ahora }));

  // JSON mal formado y errores no atendidos por las rutas.
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (error && error.type === "entity.parse.failed") return res.status(400).json({ ok: false, error: "JSON inválido" });
    if (error && error.type === "entity.too.large") return res.status(413).json({ ok: false, error: "Lo que enviaste pesa demasiado" });
    console.error(error && error.name ? `${error.name}: ${error.message}` : error);
    res.status(500).json({ ok: false, error: "Error interno del servidor" });
  });

  return app;
}

module.exports = { crearApp };
