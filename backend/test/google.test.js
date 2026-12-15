// Credencial de Google: firma, destinatario, vencimiento y de qué correos responde. Con una llave propia, sin red.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { OAuth2Client } = require("google-auth-library");
const { crearGoogle, leerGoogle } = require("../src/google");

const CLIENTE = "123-abc.apps.googleusercontent.com";
const nueva = () => crypto.generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
const llave = nueva();
const ajena = nueva();

const cliente = new OAuth2Client();
cliente.getFederatedSignonCertsAsync = async () => ({ certs: { k1: llave.publicKey }, format: "PEM" });
const google = crearGoogle({ clienteId: CLIENTE }, { cliente });

function firmar(cambios = {}, { privada = llave.privateKey, alg = "RS256" } = {}) {
  const ahora = Math.floor(Date.now() / 1000);
  const datos = { iss: "https://accounts.google.com", aud: CLIENTE, sub: "77", email: "Ana@Gmail.com", email_verified: true, name: "Ana", iat: ahora, exp: ahora + 3600, ...cambios };
  const texto = [{ alg, kid: "k1", typ: "JWT" }, datos].map((x) => Buffer.from(JSON.stringify(x)).toString("base64url")).join(".");
  return `${texto}.${alg === "none" ? "" : crypto.sign("RSA-SHA256", Buffer.from(texto), privada).toString("base64url")}`;
}

test("una credencial buena dice quién es, con el correo en minúsculas", async () => {
  const { emitidaEn, ...quien } = await google.verificar(firmar());
  assert.deepEqual(quien, { sub: "77", correo: "ana@gmail.com", correoSinConfirmar: null, nombre: "Ana" });
  assert.ok(Math.abs(Date.now() - emitidaEn) < 5000);
});

test("rechaza la de otra app, la vencida, la de otro emisor, la de otra firma, la alterada y lo que no es una credencial", async () => {
  const ayer = Math.floor(Date.now() / 1000) - 86_400;
  const [cabeza, , firma] = firmar().split(".");
  const alterada = [cabeza, Buffer.from(JSON.stringify({ sub: "1" })).toString("base64url"), firma].join(".");
  const malas = [
    firmar({ aud: "otra.apps.googleusercontent.com" }), firmar({ iat: ayer, exp: ayer + 3600 }), firmar({ iss: "https://malo.com" }),
    firmar({}, { privada: ajena.privateKey }), firmar({}, { alg: "none" }), alterada, "", undefined, 5, {}, "x", "x".repeat(6000),
  ];
  for (const [i, mala] of malas.entries()) {
    await assert.rejects(google.verificar(mala), (e) => e.status === 400 && !e.message.includes("ey"), `caso ${i}`);
  }
});

test("solo toma el correo si Google responde por él", async () => {
  const leer = async (cambios) => {
    const { correo, correoSinConfirmar } = await google.verificar(firmar(cambios));
    return [correo, correoSinConfirmar];
  };
  assert.deepEqual(await leer({ email: "ana@negocio.mx", hd: "negocio.mx" }), ["ana@negocio.mx", null]);
  assert.deepEqual(await leer({ email: "ana@hotmail.com" }), [null, "ana@hotmail.com"]);
  assert.deepEqual(await leer({ email_verified: false }), [null, "ana@gmail.com"]);
  assert.deepEqual(await leer({ email: undefined }), [null, null]);
});

test("configuración: vacía apaga Google y una mal escrita no arranca", () => {
  assert.deepEqual(leerGoogle({}), { clienteId: null, problema: null });
  assert.equal(crearGoogle(leerGoogle({})), null);
  assert.equal(leerGoogle({ PEDIMO_GOOGLE_CLIENTE_ID: CLIENTE }).clienteId, CLIENTE);
  assert.match(leerGoogle({ PEDIMO_GOOGLE_CLIENTE_ID: "123" }).problema, /googleusercontent/);
});
