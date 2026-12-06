// Hash de la INE y arranque del servidor sin la clave.

const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { leerIne } = require("../src/ine");
const { urlBasePrueba } = require("./ayudantes/entornoPrueba");

const INE = "ABCDEF12345678XY99";
const CLAVE = "a".repeat(32);

beforeEach(() => {
  process.env.PEDIMO_CLAVE_INE = CLAVE;
});

test("leerIne: mismo hash para la misma INE, distinto con otra INE u otra clave, sin el número completo", () => {
  const a = leerIne(INE);
  assert.deepEqual(Object.keys(a), ["ineHash", "ineUltimos4"]);
  assert.match(a.ineHash, /^[0-9a-f]{64}$/);
  assert.equal(a.ineUltimos4, "XY99");
  assert.deepEqual(leerIne(` ${INE.toLowerCase()} `), a);
  assert.notEqual(leerIne("BBCDEF12345678XY99").ineHash, a.ineHash);
  process.env.PEDIMO_CLAVE_INE = "b".repeat(32);
  assert.notEqual(leerIne(INE).ineHash, a.ineHash);
});

test("leerIne: exige 18 letras y números; sin clave no calcula nada", () => {
  for (const mala of [INE.slice(1), `${INE}0`, "ABCDEF 2345678XY99", "ÑBCDEF12345678XY99"]) {
    assert.throws(() => leerIne(mala), { status: 400, message: /18 letras y números/ });
  }
  for (const mala of ["", null, 123456789012345678n]) assert.throws(() => leerIne(mala), { status: 400 });
  delete process.env.PEDIMO_CLAVE_INE;
  assert.throws(() => leerIne(INE), /PEDIMO_CLAVE_INE/);
});

test("el servidor no arranca sin PEDIMO_CLAVE_INE o con una corta", () => {
  // Vacía y no ausente: dotenv no reemplaza una variable ya definida por la de .env.
  for (const clave of ["", "corta", " ".repeat(40), "a".repeat(31)]) {
    const r = spawnSync(process.execPath, ["index.js"], {
      cwd: path.join(__dirname, ".."),
      env: { ...process.env, DATABASE_URL: urlBasePrueba(), PORT: "0", PEDIMO_CLAVE_INE: clave },
      encoding: "utf8",
      timeout: 15_000,
    });
    assert.equal(r.status, 1, `clave de ${clave.length}`);
    assert.match(r.stderr, /PEDIMO_CLAVE_INE/);
    assert.ok(!r.stdout.includes("API en"));
  }
});
