// Cómo se envían los códigos por correo, según PEDIMO_CORREO (ver .env.example y docs/acceso.md).

const MODOS = ["apagado", "simulado", "smtp"];
const VARIABLES_SMTP = {
  host: "PEDIMO_SMTP_HOST",
  usuario: "PEDIMO_SMTP_USUARIO",
  contrasena: "PEDIMO_SMTP_CONTRASENA",
  remitente: "PEDIMO_SMTP_REMITENTE",
};
const CORREO_APAGADO = Object.freeze({ modo: "apagado", problema: null });

/** @returns { modo, problema, ... }. Con `problema` (texto) el servidor no arranca (index.js). */
function leerCorreos(env = process.env) {
  const leer = (nombre) => (env[nombre] ?? "").trim();
  const modo = leer("PEDIMO_CORREO") || "apagado";
  if (!MODOS.includes(modo)) return { modo: "apagado", problema: `PEDIMO_CORREO debe ser ${MODOS.join(", ")}` };
  if (modo === "apagado") return CORREO_APAGADO;
  if (modo === "simulado") {
    // Escribe en la consola los códigos con los que se entra.
    return { modo, problema: env.NODE_ENV === "production" ? "PEDIMO_CORREO=simulado es solo para desarrollo" : null };
  }
  const datos = Object.fromEntries(Object.entries(VARIABLES_SMTP).map(([campo, nombre]) => [campo, leer(nombre)]));
  const faltan = Object.keys(datos).filter((campo) => datos[campo] === "").map((campo) => VARIABLES_SMTP[campo]);
  if (faltan.length > 0) return { modo, problema: `Con PEDIMO_CORREO=smtp falta: ${faltan.join(", ")}` };
  const puerto = leer("PEDIMO_SMTP_PUERTO") || "587";
  if (!/^[1-9]\d{0,4}$/.test(puerto)) return { modo, problema: "PEDIMO_SMTP_PUERTO debe ser un número, como 587 o 465" };
  return { modo, problema: null, ...datos, puerto: Number(puerto) };
}

module.exports = { CORREO_APAGADO, leerCorreos };
