// Carga backend/.env.test y garantiza que las pruebas solo toquen la base pedimo_test.
// Nunca imprime la URL completa (contiene la contraseña).

const path = require("node:path");
const fs = require("node:fs");
const dotenv = require("dotenv");

const BASE_PRUEBA = "pedimo_test";
const ARCHIVO = path.join(__dirname, "..", "..", ".env.test");
const POOL_MINIMO = 2;
const POOL_PRUEBA = 5;

class ErrorEntornoPrueba extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = "ErrorEntornoPrueba";
  }
}

/** Devuelve la DATABASE_URL de pruebas con pool >= 2. Lanza si no apunta a pedimo_test. */
function urlBasePrueba() {
  if (!fs.existsSync(ARCHIVO)) {
    throw new ErrorEntornoPrueba("Falta backend/.env.test (ver backend/.env.example).");
  }
  // Solo lee DATABASE_URL de .env.test; override para no heredar la de .env.
  const { parsed, error } = dotenv.config({ path: ARCHIVO, override: true, quiet: true });
  if (error) throw new ErrorEntornoPrueba("No se pudo leer backend/.env.test.");
  const texto = parsed && parsed.DATABASE_URL;
  if (!texto) throw new ErrorEntornoPrueba("backend/.env.test no define DATABASE_URL.");
  if (texto.includes("CAMBIAR_CONTRASENA")) {
    throw new ErrorEntornoPrueba("Completa la contraseña en backend/.env.test (CAMBIAR_CONTRASENA).");
  }

  let url;
  try {
    url = new URL(texto);
  } catch {
    throw new ErrorEntornoPrueba("DATABASE_URL de backend/.env.test no es una URL válida.");
  }
  const base = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (base !== BASE_PRUEBA) {
    throw new ErrorEntornoPrueba(`DATABASE_URL de pruebas apunta a "${base}", no a "${BASE_PRUEBA}". Se detienen las pruebas.`);
  }

  const limite = url.searchParams.get("connection_limit");
  if (limite === null) {
    url.searchParams.set("connection_limit", String(POOL_PRUEBA));
  } else if (!(Number.parseInt(limite, 10) >= POOL_MINIMO)) {
    throw new ErrorEntornoPrueba(`connection_limit=${limite} en .env.test; las pruebas de concurrencia necesitan al menos ${POOL_MINIMO}.`);
  }

  process.env.DATABASE_URL = url.toString();
  return url.toString();
}

module.exports = { urlBasePrueba, ErrorEntornoPrueba, BASE_PRUEBA, POOL_MINIMO };
