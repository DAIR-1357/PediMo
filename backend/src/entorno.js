// Configuración de entorno. Se lee en cada llamada para que las pruebas puedan cambiar process.env.

const LARGO_MINIMO_CLAVE = 32;

function leerClave(texto) {
  const clave = (texto ?? "").trim();
  return clave.length >= LARGO_MINIMO_CLAVE ? clave : null;
}

/** Cada clave es null si falta o es corta. Sin alguna de ellas el servidor no arranca (index.js). */
function leerEntorno(env = process.env) {
  return { claveIne: leerClave(env.PEDIMO_CLAVE_INE), claveFotos: leerClave(env.PEDIMO_CLAVE_FOTOS) };
}

module.exports = { leerEntorno };
