// Configuración de la app instalable (ver .env.example y docs/app-android.md).

const APLICACION_INICIAL = Object.freeze({ soloApp: false, versionMinima: 1, proxies: 0, problema: null });

/** @returns { soloApp, versionMinima, proxies, problema }. proxies: cuántos hay delante del servidor, para saber la IP de quien llama. Con `problema` (texto) el servidor no arranca (index.js). */
function leerAplicacion(env = process.env) {
  const soloApp = (env.PEDIMO_SOLO_APP ?? "").trim() || "no";
  const version = (env.PEDIMO_APP_VERSION_MINIMA ?? "").trim() || "1";
  if (!["si", "no"].includes(soloApp)) return { ...APLICACION_INICIAL, problema: "PEDIMO_SOLO_APP debe ser si o no" };
  if (!/^[1-9]\d{0,8}$/.test(version)) {
    return { ...APLICACION_INICIAL, problema: "PEDIMO_APP_VERSION_MINIMA debe ser un entero positivo" };
  }
  const proxies = (env.PEDIMO_PROXIES ?? "").trim() || "0";
  if (!/^\d$/.test(proxies)) return { ...APLICACION_INICIAL, problema: "PEDIMO_PROXIES debe ser un número de 0 a 9" };
  return { soloApp: soloApp === "si", versionMinima: Number(version), proxies: Number(proxies), problema: null };
}

module.exports = { APLICACION_INICIAL, leerAplicacion };
