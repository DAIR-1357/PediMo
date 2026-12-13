const { test } = require("node:test");
const assert = require("node:assert/strict");
const { leerRutas, crearRutas } = require("../src/rutasMapa");

const NEGOCIO = { latitud: 17.666, longitud: -99.38 };
const CASA = { latitud: 17.676, longitud: -99.38 }; // 1,112 m en línea recta

test("leerRutas: por omisión línea recta; ors exige clave", () => {
  assert.deepEqual(leerRutas({}), { modo: "linea", problema: null, clave: "" });
  assert.match(leerRutas({ PEDIMO_RUTAS: "ors" }).problema, /PEDIMO_ORS_CLAVE/);
  assert.equal(leerRutas({ PEDIMO_RUTAS: "ors", PEDIMO_ORS_CLAVE: "k" }).problema, null);
  assert.match(leerRutas({ PEDIMO_RUTAS: "google" }).problema, /PEDIMO_RUTAS/);
});

test("modo línea: recta por el factor, sin consultar a nadie", async () => {
  const rutas = crearRutas({ modo: "linea" }, { consultar: () => assert.fail("no debe consultar") });
  assert.deepEqual(await rutas.medir(NEGOCIO, CASA, 130), { metros: 1446, fuente: "linea" });
});

test("modo ors: usa la distancia del servicio y la guarda para puntos cercanos", async () => {
  let llamadas = 0;
  const consultar = async (url, opciones) => {
    llamadas += 1;
    assert.equal(opciones.headers.Authorization, "clave");
    assert.deepEqual(JSON.parse(opciones.body).coordinates, [[-99.38, 17.666], [-99.38, 17.676]]);
    return { ok: true, json: async () => ({ routes: [{ summary: { distance: 1630.4 } }] }) };
  };
  const rutas = crearRutas({ modo: "ors", clave: "clave" }, { consultar });
  assert.deepEqual(await rutas.medir(NEGOCIO, CASA, 130), { metros: 1630, fuente: "ors" });
  await rutas.medir(NEGOCIO, { latitud: 17.67601, longitud: -99.38001 }, 130);
  assert.equal(llamadas, 1);
});

test("modo ors: si falla o responde mal, usa la línea recta y lo registra", async () => {
  const errores = [];
  const registrarError = (m) => errores.push(m);
  const caida = crearRutas({ modo: "ors", clave: "k" }, { consultar: async () => { throw new Error("sin red"); }, registrarError });
  assert.deepEqual(await caida.medir(NEGOCIO, CASA, 130), { metros: 1446, fuente: "linea" });
  const mala = crearRutas({ modo: "ors", clave: "k" }, { consultar: async () => ({ ok: false, status: 403 }), registrarError });
  assert.deepEqual(await mala.medir(NEGOCIO, CASA, 130), { metros: 1446, fuente: "linea" });
  const vacia = crearRutas({ modo: "ors", clave: "k" }, { consultar: async () => ({ ok: true, json: async () => ({}) }), registrarError });
  assert.equal((await vacia.medir(NEGOCIO, CASA, 130)).fuente, "linea");
  assert.equal(errores.length, 3);
});
