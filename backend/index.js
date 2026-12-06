require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");
const { crearApp } = require("./src/app");

const prisma = new PrismaClient();
const app = crearApp(prisma);

// El servidor solo escucha si este archivo se ejecuta directamente (node index.js).
if (require.main === module) {
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`API en http://localhost:${PORT}`);
  });
}

module.exports = { app, prisma };
