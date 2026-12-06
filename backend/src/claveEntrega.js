// Clave que el cliente dice al repartidor al recibir. Se genera solo en el servidor, al registrar el pedido.
// 4 dígitos bastan porque sincronizacion.js la bloquea al tercer intento fallido.

const crypto = require("node:crypto");

function generarClaveEntrega() {
  return String(crypto.randomInt(0, 10000)).padStart(4, "0");
}

module.exports = { generarClaveEntrega };
