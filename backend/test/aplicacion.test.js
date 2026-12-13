const { test } = require("node:test");
const assert = require("node:assert/strict");
const { leerAplicacion } = require("../src/aplicacion");

test("leerAplicacion: sin variables la web puede tomar pedidos; con valores mal escritos hay problema", () => {
  assert.deepEqual(leerAplicacion({}), { soloApp: false, versionMinima: 1, problema: null });
  assert.deepEqual(leerAplicacion({ PEDIMO_SOLO_APP: " si ", PEDIMO_APP_VERSION_MINIMA: "12" }), { soloApp: true, versionMinima: 12, problema: null });
  assert.match(leerAplicacion({ PEDIMO_SOLO_APP: "true" }).problema, /PEDIMO_SOLO_APP/);
  for (const v of ["0", "1.2", "x"]) assert.match(leerAplicacion({ PEDIMO_APP_VERSION_MINIMA: v }).problema, /VERSION_MINIMA/);
});
