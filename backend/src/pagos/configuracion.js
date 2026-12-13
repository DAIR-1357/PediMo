// Cómo se cobra con tarjeta en la app del cliente, según PEDIMO_PAGOS (ver .env.example).
//   apagado:     la app solo acepta efectivo.
//   simulado:    una pantalla de la app aprueba o rechaza el pago. Solo para desarrollo.
//   mercadopago: Checkout Pro de Mercado Pago.

const MODOS = ["apagado", "simulado", "mercadopago"];
const VARIABLES_MP = { token: "PEDIMO_MP_TOKEN", secretoWebhook: "PEDIMO_MP_SECRETO_WEBHOOK", urlApi: "PEDIMO_URL_API" };
const PAGOS_APAGADOS = Object.freeze({ modo: "apagado", problema: null });

/** @returns { modo, problema, ... }. Con `problema` el servidor no arranca. */
function leerPagos(env = process.env) {
  const leer = (nombre) => (env[nombre] ?? "").trim();
  const modo = leer("PEDIMO_PAGOS") || "apagado";
  if (!MODOS.includes(modo)) return { modo: "apagado", problema: `PEDIMO_PAGOS debe ser ${MODOS.join(", ")}` };
  if (modo === "apagado") return PAGOS_APAGADOS;
  const urlApp = leer("PEDIMO_URL_APP") || "http://localhost:5173";
  if (modo === "simulado") {
    const problema = env.NODE_ENV === "production" ? "PEDIMO_PAGOS=simulado es solo para desarrollo" : null;
    return { modo, problema, urlApp };
  }
  const datos = Object.fromEntries(Object.entries(VARIABLES_MP).map(([campo, nombre]) => [campo, leer(nombre)]));
  const faltan = Object.keys(datos).filter((campo) => datos[campo] === "").map((campo) => VARIABLES_MP[campo]);
  return { modo, problema: faltan.length > 0 ? `Con PEDIMO_PAGOS=mercadopago falta: ${faltan.join(", ")}` : null, urlApp, ...datos };
}

module.exports = { leerPagos, PAGOS_APAGADOS };
