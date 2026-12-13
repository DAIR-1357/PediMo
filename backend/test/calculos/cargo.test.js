// Cargo por cancelar un pedido con tarjeta que el negocio ya aceptó.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { calcularCargo, repartirCancelacion } = require("../../src/calculos/cancelacion");

// $300 a 2 km, cuota de $5 y propina de $10: el cliente pagó $345.
const EJEMPLO = {
  porcentaje: 50, conRepartidor: false, montoComidaCentavos: 30000, comisionCentavos: 3000, tarifaClienteCentavos: 3000,
  cuotaServicioCentavos: 500, propinaCentavos: 1000, cargoPrioridadCentavos: 0, descuentoCuponCentavos: 0,
};
const cargo = (extra) => calcularCargo({ ...EJEMPLO, ...extra });

test("la mitad de los productos y la cuota; con repartidor, también el envío", () => {
  assert.deepEqual(cargo(), { productosCentavos: 15000, comisionCentavos: 1500, conEnvio: false, cargoCentavos: 15500, devolucionCentavos: 19000 });
  assert.deepEqual(cargo({ conRepartidor: true }), { productosCentavos: 15000, comisionCentavos: 1500, conEnvio: true, cargoCentavos: 18500, devolucionCentavos: 16000 });
  assert.equal(cargo({ cargoPrioridadCentavos: 1000 }).devolucionCentavos, 20000, "la prioridad se devuelve");
});

test("de 0 a 100%, y centavos impares al centavo, medio hacia arriba", () => {
  assert.deepEqual([cargo({ porcentaje: 0 }).cargoCentavos, cargo({ porcentaje: 100 }).cargoCentavos], [500, 30500]);
  const impar = cargo({ montoComidaCentavos: 10001, comisionCentavos: 1001 });
  assert.deepEqual([impar.productosCentavos, impar.comisionCentavos], [5001, 501]);
  assert.equal(impar.cargoCentavos + impar.devolucionCentavos, 10001 + 3000 + 500 + 1000, "no se pierde ni un centavo");
});

test("el cupón no baja el cargo: si pagó menos, la devolución sale negativa", () => {
  assert.equal(cargo({ descuentoCuponCentavos: 5000 }).devolucionCentavos, 14000);
  assert.equal(cargo({ descuentoCuponCentavos: 30000 }).devolucionCentavos, -11000);
});

test("rechaza porcentajes y montos inválidos; el administrador no puede elegir DESISTIO", () => {
  for (const porcentaje of [-1, 101, 50.5, null, "50"]) assert.throws(() => cargo({ porcentaje }), RangeError);
  assert.throws(() => cargo({ montoComidaCentavos: 10.5 }), TypeError);
  assert.throws(() => repartirCancelacion({ ...EJEMPLO, causa: "DESISTIO", pagoRepartidorCentavos: 2700 }), /Causa desconocida/);
});
