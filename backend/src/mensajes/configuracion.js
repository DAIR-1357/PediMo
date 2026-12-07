// Cómo se envían los mensajes al cliente, según PEDIMO_WHATSAPP (ver .env.example).

const MODOS = ["apagado", "simulado", "meta"];
const VARIABLES_META = {
  token: "PEDIMO_WHATSAPP_TOKEN",
  idNumero: "PEDIMO_WHATSAPP_ID_NUMERO",
  secretoApp: "PEDIMO_WHATSAPP_SECRETO_APP",
  tokenWebhook: "PEDIMO_WHATSAPP_TOKEN_WEBHOOK",
};
const MENSAJES_APAGADOS = Object.freeze({ modo: "apagado", problema: null });

/** @returns { modo, problema, ... }. Con `problema` (texto) el servidor no arranca (index.js). */
function leerMensajes(env = process.env) {
  const leer = (nombre) => (env[nombre] ?? "").trim();
  const modo = leer("PEDIMO_WHATSAPP") || "apagado";
  if (!MODOS.includes(modo)) return { modo: "apagado", problema: `PEDIMO_WHATSAPP debe ser ${MODOS.join(", ")}` };
  if (modo === "apagado") return MENSAJES_APAGADOS;
  if (modo === "simulado") {
    // Escribe en la consola enlaces que muestran la clave.
    const problema = env.NODE_ENV === "production" ? "PEDIMO_WHATSAPP=simulado es solo para desarrollo" : null;
    return { modo, problema, urlApp: leer("PEDIMO_URL_APP") || "http://localhost:5173" };
  }
  const datos = Object.fromEntries(Object.entries(VARIABLES_META).map(([campo, nombre]) => [campo, leer(nombre)]));
  const faltan = Object.keys(datos).filter((campo) => datos[campo] === "").map((campo) => VARIABLES_META[campo]);
  return { modo, problema: faltan.length > 0 ? `Con PEDIMO_WHATSAPP=meta falta: ${faltan.join(", ")}` : null, ...datos };
}

module.exports = { leerMensajes, MENSAJES_APAGADOS };
