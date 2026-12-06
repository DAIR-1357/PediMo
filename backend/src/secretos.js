// Hash de PIN y contraseñas con scrypt. Cada hash lleva su sal y sus parámetros, para poder subirlos después.

const crypto = require("node:crypto");
const { promisify } = require("node:util");

const scrypt = promisify(crypto.scrypt);

const PARAMETROS = Object.freeze({ N: 2 ** 15, r: 8, p: 3 });
const MEMORIA_MAXIMA = 64 * 1024 * 1024; // N y r usan 32 MB, el límite por defecto de Node
const BYTES_SAL = 16;
const BYTES_HASH = 32;

// La misma contraseña escrita con acentos compuestos o separados debe dar el mismo hash.
const derivar = (secreto, sal, { N, r, p }) =>
  scrypt(secreto.normalize("NFC"), sal, BYTES_HASH, { N, r, p, maxmem: MEMORIA_MAXIMA });

/** @returns "scrypt$N$r$p$sal$hash", con sal y hash en base64url */
async function hashSecreto(secreto) {
  const sal = crypto.randomBytes(BYTES_SAL);
  const hash = await derivar(secreto, sal, PARAMETROS);
  const { N, r, p } = PARAMETROS;
  return ["scrypt", N, r, p, sal.toString("base64url"), hash.toString("base64url")].join("$");
}

async function verificarSecreto(secreto, guardado) {
  const [algoritmo, N, r, p, sal, hash] = guardado.split("$");
  const esperado = Buffer.from(hash ?? "", "base64url");
  if (algoritmo !== "scrypt" || esperado.length !== BYTES_HASH) throw new Error("Hash guardado con formato inválido");
  const obtenido = await derivar(secreto, Buffer.from(sal, "base64url"), { N: Number(N), r: Number(r), p: Number(p) });
  return crypto.timingSafeEqual(obtenido, esperado);
}

module.exports = { hashSecreto, verificarSecreto };
