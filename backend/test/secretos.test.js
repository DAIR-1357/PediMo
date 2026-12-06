// Hash y token, sin base de datos.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { hashSecreto, verificarSecreto } = require("../src/secretos");
const { generarToken, resumirToken } = require("../src/sesiones");
const { validarContrasena } = require("../scripts/crearAdministrador");

test("hashSecreto: sal distinta cada vez, sin el secreto en claro, y solo verifica el correcto", async () => {
  const [a, b] = await Promise.all([hashSecreto("048213"), hashSecreto("048213")]);
  assert.notEqual(a, b);
  assert.match(a, /^scrypt\$32768\$8\$3\$[\w-]{22}\$[\w-]{43}$/);
  assert.ok(!a.includes("048213"));
  assert.equal(await verificarSecreto("048213", a), true);
  assert.equal(await verificarSecreto("048213", b), true);
  for (const malo of ["048214", "48213", ""]) assert.equal(await verificarSecreto(malo, a), false, malo);
});

test("verificarSecreto: acepta acentos compuestos o separados y rechaza un hash dañado", async () => {
  const hash = await hashSecreto("contraseña larga");
  assert.equal(await verificarSecreto("contraseña larga", hash), true);
  for (const malo of ["", "048213", "scrypt$32768$8$3$abc$"]) await assert.rejects(verificarSecreto("x", malo), /formato inválido/);
});

test("token: 32 bytes al azar y resumen SHA-256", () => {
  const token = generarToken();
  assert.equal(Buffer.from(token, "base64url").length, 32);
  assert.notEqual(token, generarToken());
  assert.equal(resumirToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
});

test("validarContrasena: de 12 a 200 caracteres, sin contar espacios a los lados", () => {
  validarContrasena("a".repeat(12));
  for (const mala of ["", "a".repeat(11), " ".repeat(20), `${"a".repeat(11)} `, "a".repeat(201)]) {
    assert.throws(() => validarContrasena(mala), /contraseña/);
  }
});
