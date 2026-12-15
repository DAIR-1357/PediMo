// Contraseña que elige cada repartidor o restaurante. La del administrador tiene su propia regla en scripts/crearAdministrador.js.

const { ErrorEntrada } = require("./entrada");

const LARGO_MINIMO = 8;
const LARGO_MAXIMO = 200;

// Las que primero probaría alguien. El bloqueo por intentos frena el resto.
const COMUNES = new Set([
  "12345678", "123456789", "1234567890", "0123456789", "87654321", "987654321", "0987654321", "11223344", "12341234", "12344321",
  "password", "password1", "qwertyui", "qwertyuiop", "qwerty123", "1q2w3e4r", "abcd1234", "abc12345", "iloveyou",
  "contraseña", "contrasena", "contraseña1", "contrasena1", "teamomucho", "mexico123", "pedimo123", "pedimo1234",
  "atliaca1", "atliaca123", "repartidor", "restaurante",
]);

/** @param suyos { correo, telefono } de la cuenta, para rechazarlos como contraseña */
function leerContrasena(valor, { correo, telefono } = {}) {
  if (typeof valor !== "string" || valor.trim().length < LARGO_MINIMO) {
    throw new ErrorEntrada(`La contraseña debe tener al menos ${LARGO_MINIMO} caracteres`);
  }
  if (valor.length > LARGO_MAXIMO) throw new ErrorEntrada(`La contraseña debe tener máximo ${LARGO_MAXIMO} caracteres`);
  const simple = valor.trim().normalize("NFC").toLowerCase();
  if (COMUNES.has(simple) || /^(.)\1*$/u.test(simple)) throw new ErrorEntrada("Esa contraseña es muy fácil de adivinar. Escribe otra");
  if (telefono && simple.replace(/[\s().+-]/g, "").endsWith(telefono)) throw new ErrorEntrada("No uses tu teléfono como contraseña");
  if (correo && [correo, correo.split("@")[0]].includes(simple)) throw new ErrorEntrada("No uses tu correo como contraseña");
  return valor;
}

module.exports = { leerContrasena };
