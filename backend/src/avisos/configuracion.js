// Cómo se envían los avisos de pedido nuevo, según PEDIMO_FIREBASE_CLAVE (ver .env.example).

const fs = require("node:fs");

const AVISOS_APAGADOS = Object.freeze({ modo: "apagado", problema: null });

/** @returns { modo, problema, proyecto, correo, clave }. Con `problema` (texto) el servidor no arranca (index.js). */
function leerAvisos(env = process.env) {
  const ruta = (env.PEDIMO_FIREBASE_CLAVE ?? "").trim();
  if (ruta === "") return AVISOS_APAGADOS;
  if (ruta === "simulado") return { modo: "simulado", problema: null };
  let datos;
  try {
    datos = JSON.parse(fs.readFileSync(ruta, "utf8"));
  } catch {
    // Sin el error original: podría citar parte del archivo.
    return { ...AVISOS_APAGADOS, problema: "PEDIMO_FIREBASE_CLAVE no es la ruta de un archivo JSON que se pueda leer" };
  }
  const { type, project_id: proyecto, client_email: correo, private_key: clave } = datos ?? {};
  if (type !== "service_account" || ![proyecto, correo, clave].every((v) => typeof v === "string" && v !== "")) {
    return { ...AVISOS_APAGADOS, problema: "El archivo de PEDIMO_FIREBASE_CLAVE no es una clave de cuenta de servicio" };
  }
  return { modo: "firebase", problema: null, proyecto, correo, clave };
}

module.exports = { AVISOS_APAGADOS, leerAvisos };
