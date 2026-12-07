// Clave que el cliente dice al repartidor al recibir, y token del enlace donde el cliente la ve.
// Se generan solo en el servidor. Quien tenga el token puede leer la clave: los dos se protegen igual.
// 4 dígitos bastan para la clave porque sincronizacion.js la bloquea al tercer intento fallido.

const crypto = require("node:crypto");

/** Mientras el pedido está en uno de estos estados, la clave sirve. */
const ESTADOS_EN_CURSO = Object.freeze(["PENDIENTE", "ASIGNADO", "RECOGIDO"]);

function generarClaveEntrega() {
  return String(crypto.randomInt(0, 10000)).padStart(4, "0");
}

const generarTokenCliente = () => crypto.randomBytes(32).toString("base64url");

/** Copia serializable de un pedido para Auditoría (Decimal → texto, Date → ISO), sin la clave ni el token. */
function sinSecretos(pedido) {
  return JSON.parse(JSON.stringify({ ...pedido, claveEntrega: undefined, tokenCliente: undefined }));
}

module.exports = { ESTADOS_EN_CURSO, generarClaveEntrega, generarTokenCliente, sinSecretos };
