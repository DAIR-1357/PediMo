const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { leerAvisos } = require("../src/avisos/configuracion");
const { crearEnvioFirebase } = require("../src/avisos/firebase");

const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
  modulusLength: 2048,
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
  publicKeyEncoding: { type: "spki", format: "pem" },
});
const CUENTA = { proyecto: "prueba", correo: "a@prueba.test", clave: privateKey };
const AVISO = { tokenPush: "tel-1", titulo: "Pedido nuevo", texto: "Fonda. Ganas $27.00" };
const json = (cuerpo, status = 200) => new Response(JSON.stringify(cuerpo), { status });

test("leerAvisos: apagado, simulado, archivo válido y archivos que no sirven", (t) => {
  const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), "pedimo-avisos-"));
  t.after(() => fs.rmSync(carpeta, { recursive: true }));
  const leer = (contenido) => {
    const ruta = path.join(carpeta, "clave.json");
    fs.writeFileSync(ruta, contenido);
    return leerAvisos({ PEDIMO_FIREBASE_CLAVE: ruta });
  };
  assert.deepEqual(leerAvisos({}), { modo: "apagado", problema: null });
  assert.equal(leerAvisos({ PEDIMO_FIREBASE_CLAVE: "simulado" }).modo, "simulado");
  const valida = { type: "service_account", project_id: "p", client_email: "c", private_key: "k" };
  assert.deepEqual(leer(JSON.stringify(valida)), { modo: "firebase", problema: null, proyecto: "p", correo: "c", clave: "k" });
  for (const malo of ["SECRETO sin formato", "null", JSON.stringify({ ...valida, private_key: "" }), '{"project_info":{}}']) {
    const { modo, problema } = leer(malo);
    assert.equal(modo, "apagado");
    assert.match(problema, /PEDIMO_FIREBASE_CLAVE/);
    assert.doesNotMatch(problema, /SECRETO/);
  }
  assert.match(leerAvisos({ PEDIMO_FIREBASE_CLAVE: path.join(carpeta, "no-existe.json") }).problema, /PEDIMO_FIREBASE_CLAVE/);
});

test("firebase: firma la petición, comparte el acceso y lo renueva antes de que venza", async () => {
  let reloj = Date.UTC(2026, 11, 8);
  const accesos = [];
  const envios = [];
  const enviar = crearEnvioFirebase(CUENTA, {
    reloj: () => reloj,
    fetch: async (url, opciones) => {
      if (url.includes("oauth2")) {
        accesos.push(opciones.body.get("assertion"));
        return json({ access_token: `acceso-${accesos.length}` });
      }
      envios.push({ url, autorizacion: opciones.headers.Authorization, ...JSON.parse(opciones.body) });
      return json({ name: "x" });
    },
  });
  await Promise.all([enviar(AVISO), enviar(AVISO)]);
  assert.equal(accesos.length, 1);
  const [cabeza, contenido, firma] = accesos[0].split(".");
  assert.ok(crypto.verify("RSA-SHA256", Buffer.from(`${cabeza}.${contenido}`), publicKey, Buffer.from(firma, "base64url")));
  assert.equal(JSON.parse(Buffer.from(contenido, "base64url")).iss, CUENTA.correo);
  assert.equal(envios[0].url, "https://fcm.googleapis.com/v1/projects/prueba/messages:send");
  assert.equal(envios[0].autorizacion, "Bearer acceso-1");
  assert.deepEqual([envios[0].message.token, envios[0].message.notification.body], [AVISO.tokenPush, AVISO.texto]);

  assert.deepEqual(envios[0].message.android.notification, { channel_id: "pedidos", tag: "pedido-nuevo" });
  assert.deepEqual(envios[0].message.data, { ruta: "#/disponibles" });
  await enviar({ ...AVISO, etiqueta: "chat-7", ruta: "#/c/pedido/7" });
  assert.deepEqual([envios.at(-1).message.android.notification.tag, envios.at(-1).message.data.ruta], ["chat-7", "#/c/pedido/7"]);

  reloj += 56 * 60_000;
  await enviar(AVISO);
  assert.equal(envios.at(-1).autorizacion, "Bearer acceso-2");
});

test("firebase: solo un teléfono sin la app queda como inservible, y ningún error muestra datos", async () => {
  const fallar = (respuesta) =>
    crearEnvioFirebase(CUENTA, { fetch: async (url) => (url.includes("oauth2") ? json({ access_token: "a" }) : respuesta()) })(AVISO);
  const error = (status, errorCode) => () => json({ error: { message: "tel-1", details: [{ errorCode }] } }, status);
  await assert.rejects(fallar(error(404, "UNREGISTERED")), { inservible: true });
  await assert.rejects(fallar(error(400, "INVALID_ARGUMENT")), { inservible: false, message: "Firebase 400, INVALID_ARGUMENT" });
  await assert.rejects(fallar(() => new Response("<html>", { status: 503 })), { inservible: false, message: "Firebase 503" });
  await assert.rejects(fallar(() => { throw new Error("tel-1"); }), { inservible: false, message: "Sin respuesta de Google" });
});

test("firebase: si Google no da acceso, el siguiente aviso lo vuelve a pedir", async () => {
  let intentos = 0;
  const enviar = crearEnvioFirebase(CUENTA, {
    fetch: async (url) => {
      if (!url.includes("oauth2")) return json({});
      intentos += 1;
      return intentos === 1 ? json({}, 500) : json({ access_token: "a" });
    },
  });
  await assert.rejects(enviar(AVISO), /no dio acceso/);
  await enviar(AVISO);
  assert.equal(intentos, 2);
});
