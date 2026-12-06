const { test } = require("node:test");
const assert = require("node:assert/strict");
const { calcularCierreDia } = require("../../src/calculos/cierre");
const { calcularPedido } = require("../../src/calculos");
const { PARAMETROS } = require("../fixtures/parametros");

// Ejemplo del documento: pedido de $300 a 2 km, tarifa $30, cliente paga $330.
const PEDIDO_300 = {
  tarifaClienteCentavos: 3000,
  comisionEnvioCentavos: 300,
  pagoRepartidorCentavos: 2700,
  totalCobradoCentavos: 33000,
};

test("cierre con el ejemplo de $300 a 2 km: efectivo $3, ganancias $27, cobrado $330", () => {
  assert.deepEqual(calcularCierreDia([PEDIDO_300]), {
    efectivoAEntregarCentavos: 300,
    gananciasCentavos: 2700,
    totalCobradoCentavos: 33000,
  });
});

test("el ejemplo coincide con el motor de cálculo del pedido", () => {
  const r = calcularPedido({ montoComida: "300", distanciaKm: "2", ...PARAMETROS });
  const cierre = calcularCierreDia([
    {
      tarifaClienteCentavos: r.tarifaCliente,
      comisionEnvioCentavos: r.comisionEnvio,
      pagoRepartidorCentavos: r.pagoRepartidor,
      totalCobradoCentavos: r.totalCliente,
    },
  ]);
  assert.deepEqual(cierre, { efectivoAEntregarCentavos: 300, gananciasCentavos: 2700, totalCobradoCentavos: 33000 });
});

test("dos pedidos se suman campo por campo, sin mezclar campos", () => {
  // Segundo pedido: $100 a 0.8 km, tarifa $20 → repartidor $18, plataforma $2, cliente $120.
  const pedido100 = {
    tarifaClienteCentavos: 2000,
    comisionEnvioCentavos: 200,
    pagoRepartidorCentavos: 1800,
    totalCobradoCentavos: 12000,
  };
  assert.deepEqual(calcularCierreDia([PEDIDO_300, pedido100]), {
    efectivoAEntregarCentavos: 500,
    gananciasCentavos: 4500,
    totalCobradoCentavos: 45000,
  });
});

test("lista vacía devuelve ceros", () => {
  assert.deepEqual(calcularCierreDia([]), {
    efectivoAEntregarCentavos: 0,
    gananciasCentavos: 0,
    totalCobradoCentavos: 0,
  });
});

test("rechaza montos que no son enteros seguros", () => {
  for (const campo of ["tarifaClienteCentavos", "comisionEnvioCentavos", "pagoRepartidorCentavos", "totalCobradoCentavos"]) {
    for (const malo of [3.5, "300", null, undefined, NaN, Number.MAX_SAFE_INTEGER + 1]) {
      assert.throws(() => calcularCierreDia([{ ...PEDIDO_300, [campo]: malo }]), TypeError, `${campo}=${malo}`);
    }
  }
});

test("rechaza negativos salvo en comisionEnvio", () => {
  for (const campo of ["tarifaClienteCentavos", "pagoRepartidorCentavos", "totalCobradoCentavos"]) {
    assert.throws(() => calcularCierreDia([{ ...PEDIDO_300, id: 9, [campo]: -1 }]), /Pedido 9: .*no negativo/);
  }
});

test("tarifa de $15 y pago de $15: comisión de envío 0", () => {
  const pedido = { id: 1, tarifaClienteCentavos: 1500, pagoRepartidorCentavos: 1500, comisionEnvioCentavos: 0, totalCobradoCentavos: 11500 };
  assert.deepEqual(calcularCierreDia([pedido]), {
    efectivoAEntregarCentavos: 0,
    gananciasCentavos: 1500,
    totalCobradoCentavos: 11500,
  });
});

test("pago mínimo mayor que la tarifa: comisión negativa sin error (la plataforma pone la diferencia)", () => {
  // Tarifa $12, el repartidor recibe el mínimo de $15 → comisión de envío -$3.
  const pedido = { id: 2, tarifaClienteCentavos: 1200, pagoRepartidorCentavos: 1500, comisionEnvioCentavos: -300, totalCobradoCentavos: 11200 };
  assert.deepEqual(calcularCierreDia([pedido]), {
    efectivoAEntregarCentavos: -300,
    gananciasCentavos: 1500,
    totalCobradoCentavos: 11200,
  });
  // Junto con el pedido de $300: 300 - 300 = 0 a entregar.
  assert.equal(calcularCierreDia([PEDIDO_300, pedido]).efectivoAEntregarCentavos, 0);
});

test("rechaza pedido incoherente con el id del pedido en el error", () => {
  assert.throws(
    () => calcularCierreDia([PEDIDO_300, { ...PEDIDO_300, id: 42, pagoRepartidorCentavos: 2800 }]),
    (err) => err instanceof RangeError && /^Pedido 42: .*no es igual a la tarifa del envío \(3000\)/.test(err.message)
  );
  // Comisión negativa incoherente también se rechaza.
  assert.throws(
    () => calcularCierreDia([{ id: 43, tarifaClienteCentavos: 1200, pagoRepartidorCentavos: 1500, comisionEnvioCentavos: -200, totalCobradoCentavos: 11200 }]),
    (err) => err instanceof RangeError && /^Pedido 43: /.test(err.message)
  );
});

test("exige tarifaClienteCentavos en cada pedido", () => {
  const { tarifaClienteCentavos, ...sinTarifa } = PEDIDO_300;
  assert.throws(() => calcularCierreDia([{ ...sinTarifa, id: 7 }]), /Pedido 7: tarifaClienteCentavos/);
});

test("rechaza entrada que no es lista", () => {
  assert.throws(() => calcularCierreDia(null), TypeError);
});
