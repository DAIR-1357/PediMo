require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");
const { crearApp } = require("./src/app");
const { leerEntorno } = require("./src/entorno");

const prisma = new PrismaClient();
const app = crearApp(prisma);

// El servidor solo escucha si este archivo se ejecuta directamente (node index.js).
if (require.main === module) {
  const { claveIne, claveFotos } = leerEntorno();
  for (const [nombre, clave] of [["PEDIMO_CLAVE_INE", claveIne], ["PEDIMO_CLAVE_FOTOS", claveFotos]]) {
    if (clave !== null) continue;
    console.error(`Falta ${nombre} o tiene menos de 32 caracteres (ver .env.example). El servidor no arranca.`);
    process.exit(1);
  }
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`API en http://localhost:${PORT}`);
  });
}

module.exports = { app, prisma };
