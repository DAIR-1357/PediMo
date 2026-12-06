// Configuración de entorno. Se lee en cada llamada para que las pruebas puedan cambiar process.env.

/**
 * - produccion: NODE_ENV === "production".
 * - idPorEncabezado: aceptar X-Repartidor-Id. Solo si PEDIMO_ID_POR_ENCABEZADO === "true"
 *   y NO es producción. Provisional: antes del piloto se reemplaza por PIN o token por repartidor.
 */
function leerEntorno(env = process.env) {
  const produccion = env.NODE_ENV === "production";
  const idPorEncabezado = !produccion && env.PEDIMO_ID_POR_ENCABEZADO === "true";
  return { produccion, idPorEncabezado };
}

module.exports = { leerEntorno };
