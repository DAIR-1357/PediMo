// Distancia entre dos puntos del mapa. Funciones puras, en metros enteros.
// Se usa para el envío de los pedidos de la app cuando el servicio de rutas no responde.

const RADIO_TIERRA_M = 6_371_008.8; // Radio medio (IUGG)

function validarPunto(p, nombre) {
  const ok =
    p && typeof p.latitud === "number" && typeof p.longitud === "number" &&
    Math.abs(p.latitud) <= 90 && Math.abs(p.longitud) <= 180;
  if (!ok) throw new TypeError(`${nombre} debe tener latitud y longitud numéricas`);
}

/**
 * Distancia en línea recta (haversine).
 * @param {{latitud:number, longitud:number}} a
 * @param {{latitud:number, longitud:number}} b
 * @returns {number} metros enteros, redondeados
 */
function distanciaLineaRecta(a, b) {
  validarPunto(a, "El origen");
  validarPunto(b, "El destino");
  const rad = (g) => (g * Math.PI) / 180;
  const dLat = rad(b.latitud - a.latitud);
  const dLon = rad(b.longitud - a.longitud);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitud)) * Math.cos(rad(b.latitud)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * RADIO_TIERRA_M * Math.asin(Math.min(1, Math.sqrt(h))));
}

/**
 * Aproxima la distancia por calles: línea recta por el factor configurado (Parametros.factorRuta, 1.30 = 130 centésimas).
 * @param {number} metros entero no negativo
 * @param {number} factorCentesimas entero de 100 a 300
 */
function aplicarFactor(metros, factorCentesimas) {
  if (!Number.isSafeInteger(metros) || metros < 0) throw new TypeError(`metros debe ser un entero no negativo (recibido: ${metros})`);
  if (!Number.isInteger(factorCentesimas) || factorCentesimas < 100 || factorCentesimas > 300) {
    throw new RangeError(`El factor de ruta debe estar entre 1.00 y 3.00 (recibido: ${factorCentesimas / 100})`);
  }
  return Math.round((metros * factorCentesimas) / 100);
}

/** Metros → km con 2 decimales hacia arriba (como texto), el formato de Pedido.distanciaKm. 1 m más cae en el tramo siguiente. */
function metrosAKm(metros) {
  if (!Number.isSafeInteger(metros) || metros < 0) throw new TypeError(`metros debe ser un entero no negativo (recibido: ${metros})`);
  const decametros = Math.max(1, Math.ceil(metros / 10));
  return `${Math.floor(decametros / 100)}.${String(decametros % 100).padStart(2, "0")}`;
}

module.exports = { distanciaLineaRecta, aplicarFactor, metrosAKm, validarPunto };
