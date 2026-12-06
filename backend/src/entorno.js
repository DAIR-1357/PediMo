// Configuración de entorno. Se lee en cada llamada para que las pruebas puedan cambiar process.env.

const LARGO_MINIMO_CLAVE = 32;

/** claveIne: PEDIMO_CLAVE_INE, o null si falta o es corta. Sin ella el servidor no arranca (index.js). */
function leerEntorno(env = process.env) {
  const clave = (env.PEDIMO_CLAVE_INE ?? "").trim();
  return { claveIne: clave.length >= LARGO_MINIMO_CLAVE ? clave : null };
}

module.exports = { leerEntorno };
