const { test } = require("node:test");
const assert = require("node:assert/strict");
const { quitarProductos } = require("../../src/calculos/quitarProductos");

// Ejemplo del documento: $300 de productos a 2 km. Cliente $330 más $5 de cuota; comisión $30.
const MONTOS = { montoComidaCentavos: 30000, tarifaClienteCentavos: 3000, cuotaServicioCentavos: 500, propinaCentavos: 1000, cargoPrioridadCentavos: 1000, descuentoCuponCentavos: 0, saldoUsadoCentavos: 0 };
const calcular = (cambios, quedan = [{ precioCentavos: 10000, cantidad: 2 }]) => quitarProductos({ montos: { ...MONTOS, ...cambios }, quedan, comisionPb: 1000 });

test("bajan los productos y la comisión; envío, cuota, propina y prioridad siguen igual", () => {
  assert.deepEqual(calcular(), {
    montoComidaCentavos: 20000, comisionCentavos: 2000, descuentoCuponCentavos: 0, saldoUsadoCentavos: 0, diferenciaCentavos: 10000, aPagoCentavos: 10000, aSaldoCentavos: 0,
  });
});

test("el cupón se conserva, sin pasar de los productos y el envío que quedan", () => {
  assert.equal(calcular({ descuentoCuponCentavos: 5000 }).descuentoCuponCentavos, 5000);
  const r = calcular({ descuentoCuponCentavos: 20000 }, [{ precioCentavos: 1000, cantidad: 1 }]);
  assert.deepEqual([r.descuentoCuponCentavos, r.diferenciaCentavos], [4000, 13000]);
});

test("lo que no cabe en la tarjeta o el efectivo regresa a su saldo", () => {
  // Total $355: $345 con saldo y $10 con tarjeta.
  const r = calcular({ saldoUsadoCentavos: 34500 });
  assert.deepEqual([r.aPagoCentavos, r.aSaldoCentavos, r.saldoUsadoCentavos], [1000, 9000, 25500]);
  const poco = calcular({ saldoUsadoCentavos: 5000 });
  assert.deepEqual([poco.aPagoCentavos, poco.aSaldoCentavos, poco.saldoUsadoCentavos], [10000, 0, 5000]);
});

test("redondea la comisión al centavo y rechaza lo que no puede ser", () => {
  assert.equal(calcular({}, [{ precioCentavos: 1555, cantidad: 1 }]).comisionCentavos, 156);
  assert.throws(() => calcular({}, []), TypeError);
  assert.throws(() => calcular({}, [{ precioCentavos: 40000, cantidad: 1 }]), TypeError);
});
