// Configuración de entorno. Se lee en cada llamada para que las pruebas puedan cambiar process.env.

const LARGO_MINIMO_TOKEN = 32; // también el de la clave de la INE

/**
 * - produccion: NODE_ENV === "production".
 * - idPorEncabezado: aceptar X-Repartidor-Id. Solo si PEDIMO_ID_POR_ENCABEZADO === "true"
 *   y NO es producción. Provisional: antes del piloto se reemplaza por PIN o token por repartidor.
 * - tokenAdmin: PEDIMO_ADMIN_TOKEN, o null si falta, es corto o es producción (panel cerrado).
 *   Provisional: antes del piloto se reemplaza por inicio de sesión.
 * - claveIne: PEDIMO_CLAVE_INE, o null si falta o es corta. Sin ella el servidor no arranca (index.js).
 */
function leerEntorno(env = process.env) {
  const produccion = env.NODE_ENV === "production";
  const idPorEncabezado = !produccion && env.PEDIMO_ID_POR_ENCABEZADO === "true";
  const token = env.PEDIMO_ADMIN_TOKEN ?? "";
  const tokenAdmin = !produccion && token.length >= LARGO_MINIMO_TOKEN ? token : null;
  const clave = (env.PEDIMO_CLAVE_INE ?? "").trim();
  const claveIne = clave.length >= LARGO_MINIMO_TOKEN ? clave : null;
  return { produccion, idPorEncabezado, tokenAdmin, claveIne };
}

module.exports = { leerEntorno };
