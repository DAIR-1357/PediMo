// De la INE solo se guardan un HMAC, para detectar repetidas, y los últimos 4 caracteres.
// HMAC y no SHA-256 simple: la clave de elector se puede adivinar probando, y sin la clave del servidor no hay con qué comparar.
// Si PEDIMO_CLAVE_INE se pierde o cambia, hay que volver a capturar todas las INE.

const crypto = require("node:crypto");
const { ErrorEntrada, leerTexto } = require("./entrada");
const { leerEntorno } = require("./entorno");

const FORMATO = /^[A-Z0-9]{18}$/; // clave de elector

function huella(texto) {
  const { claveIne } = leerEntorno();
  if (claveIne === null) throw new Error("Falta PEDIMO_CLAVE_INE");
  return crypto.createHmac("sha256", claveIne).update(texto).digest("hex");
}

/** Huella del teléfono de una cuenta eliminada que estaba bloqueada. El prefijo la separa de las de INE. */
const hashTelefono = (telefono) => huella(`telefono:${telefono}`);

/** @returns los campos que se guardan; el número completo no sale de aquí */
function leerIne(valor) {
  const ine = leerTexto(valor, "la INE", 100).toUpperCase();
  if (!FORMATO.test(ine)) throw new ErrorEntrada("Escribe la clave de elector de la INE: 18 letras y números, sin espacios");
  return { ineHash: huella(ine), ineUltimos4: ine.slice(-4) };
}

module.exports = { hashTelefono, leerIne };
