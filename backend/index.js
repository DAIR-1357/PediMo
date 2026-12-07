require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");
const { crearApp } = require("./src/app");
const { leerEntorno } = require("./src/entorno");
const { iniciarCola } = require("./src/mensajes/cola");
const { leerMensajes } = require("./src/mensajes/configuracion");
const { crearEnvio } = require("./src/mensajes/whatsapp");

const prisma = new PrismaClient();
const mensajes = leerMensajes();
const app = crearApp(prisma, { mensajes });

// El servidor solo escucha si este archivo se ejecuta directamente (node index.js).
if (require.main === module) {
  const { claveIne, claveFotos } = leerEntorno();
  for (const [nombre, clave] of [["PEDIMO_CLAVE_INE", claveIne], ["PEDIMO_CLAVE_FOTOS", claveFotos]]) {
    if (clave !== null) continue;
    console.error(`Falta ${nombre} o tiene menos de 32 caracteres (ver .env.example). El servidor no arranca.`);
    process.exit(1);
  }
  if (mensajes.problema !== null) {
    console.error(`${mensajes.problema} (ver .env.example). El servidor no arranca.`);
    process.exit(1);
  }
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(`API en http://localhost:${PORT}. Mensajes al cliente: ${mensajes.modo}`);
    if (mensajes.modo !== "apagado") iniciarCola(prisma, { enviar: crearEnvio(mensajes) });
  });
}

module.exports = { app, prisma };
