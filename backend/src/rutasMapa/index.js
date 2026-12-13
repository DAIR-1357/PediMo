// Distancia por calles entre el negocio y el punto que marcó el cliente, según PEDIMO_RUTAS (ver .env.example).
//   linea:    línea recta × factorRuta. Sin servicios externos.
//   ors:      OpenRouteService (perfil driving-car). Si falla o tarda, línea recta × factorRuta.
//   simulado: línea recta × factorRuta, para desarrollo y pruebas (igual que linea, pero se nota en la consola).
// Nunca lanza por el servicio: el cliente siempre recibe una cotización.

const { distanciaLineaRecta, aplicarFactor } = require("../calculos/distancia");

const MODOS = ["linea", "ors", "simulado"];
const ESPERA_MS = 4000;
const MAX_CACHE = 2000;
const URL_ORS = "https://api.openrouteservice.org/v2/directions/driving-car";

/** @returns { modo, problema, clave }. Con `problema` el servidor no arranca. */
function leerRutas(env = process.env) {
  const modo = (env.PEDIMO_RUTAS ?? "").trim() || "linea";
  if (!MODOS.includes(modo)) return { modo: "linea", problema: `PEDIMO_RUTAS debe ser ${MODOS.join(", ")}` };
  const clave = (env.PEDIMO_ORS_CLAVE ?? "").trim();
  if (modo === "ors" && !clave) return { modo, problema: "Con PEDIMO_RUTAS=ors falta PEDIMO_ORS_CLAVE" };
  return { modo, problema: null, clave };
}

/** Redondea a 4 decimales (unos 11 m): puntos casi iguales comparten la consulta guardada. */
const llave = (a, b) => [a.latitud, a.longitud, b.latitud, b.longitud].map((n) => n.toFixed(4)).join(",");

/**
 * @param config lo que devuelve leerRutas()
 * @param opciones.consultar para las pruebas: reemplaza a fetch
 * @returns {{ medir(origen, destino, factorCentesimas): Promise<{metros:number, fuente:"ors"|"linea"}> }}
 */
function crearRutas(config = { modo: "linea" }, { consultar = fetch, registrarError = console.error } = {}) {
  const cache = new Map();

  async function consultarOrs(origen, destino) {
    const r = await consultar(URL_ORS, {
      method: "POST",
      headers: { Authorization: config.clave, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ coordinates: [[origen.longitud, origen.latitud], [destino.longitud, destino.latitud]] }),
      signal: AbortSignal.timeout(ESPERA_MS),
    });
    if (!r.ok) throw new Error(`OpenRouteService respondió ${r.status}`);
    const metros = (await r.json())?.routes?.[0]?.summary?.distance;
    if (typeof metros !== "number" || !(metros >= 0)) throw new Error("OpenRouteService no devolvió la distancia");
    return Math.round(metros);
  }

  return {
    async medir(origen, destino, factorCentesimas) {
      const recta = () => ({ metros: aplicarFactor(distanciaLineaRecta(origen, destino), factorCentesimas), fuente: "linea" });
      if (config.modo !== "ors") return recta();
      const k = llave(origen, destino);
      if (cache.has(k)) return { metros: cache.get(k), fuente: "ors" };
      try {
        const metros = await consultarOrs(origen, destino);
        if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
        cache.set(k, metros);
        return { metros, fuente: "ors" };
      } catch (error) {
        registrarError(`Rutas: ${error.message}. Se usa línea recta`);
        return recta();
      }
    },
  };
}

module.exports = { leerRutas, crearRutas };
