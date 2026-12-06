// Se ejecuta antes de npm test: aplica las migraciones sobre pedimo_test.
// Se detiene si .env.test no apunta a pedimo_test.

const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { urlBasePrueba } = require("./entornoPrueba");

try {
  const url = urlBasePrueba();
  const opciones = {
    cwd: path.join(__dirname, "..", ".."),
    // DATABASE_URL explícita: prisma.config.ts carga .env, pero dotenv no sobrescribe variables ya definidas.
    env: { ...process.env, DATABASE_URL: url },
    stdio: ["ignore", "inherit", "inherit"],
    shell: process.platform === "win32",
  };
  execFileSync("npx", ["prisma", "migrate", "deploy"], opciones);
  // migrate deploy no regenera el cliente; sin esto las pruebas no ven los campos nuevos.
  execFileSync("npx", ["prisma", "generate"], opciones);
} catch (error) {
  console.error(`No se preparó la base de pruebas: ${error.name === "ErrorEntornoPrueba" ? error.message : "falló prisma migrate deploy"}`);
  process.exit(1);
}
