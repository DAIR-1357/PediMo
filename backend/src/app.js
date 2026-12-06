// Construye la app de Express con el cliente de Prisma que se le pase (desarrollo o pruebas).

const express = require("express");
const cors = require("cors");
const { crearRutasRepartidor } = require("./rutas/repartidor");

function crearApp(prisma) {
  const app = express();

  app.use(cors());
  app.use(express.json());

  app.get("/api/health", async (req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, db: "conectada" });
    } catch (error) {
      res.status(500).json({ ok: false, error: "No se pudo conectar a la base de datos" });
    }
  });

  app.use("/api/repartidor", crearRutasRepartidor(prisma));

  // JSON mal formado fuera de las rutas del repartidor.
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (error && error.type === "entity.parse.failed") return res.status(400).json({ ok: false, error: "JSON inválido" });
    console.error(error && error.name ? `${error.name}: ${error.message}` : error);
    res.status(500).json({ ok: false, error: "Error interno del servidor" });
  });

  return app;
}

module.exports = { crearApp };
