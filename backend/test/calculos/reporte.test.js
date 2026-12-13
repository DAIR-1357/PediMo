const { test } = require("node:test");
const assert = require("node:assert/strict");
const { calcularCuentaRepartidor, calcularReporte } = require("../../src/calculos/reporte");

/** Ejemplo del documento: $300 a 2 km. */
const ejemplo = (cambios = {}) => ({
  id: 1,
  estado: "ENTREGADO",
  montoComidaCentavos: 30000,
  comisionCentavos: 3000,
  tarifaClienteCentavos: 3000,
  pagoRepartidorCentavos: 2700,
  comisionEnvioCentavos: 300,
  ...cambios,
});

test("cuenta del ejemplo de $300 a 2 km: gana $27 y debe entregar $3", () => {
  assert.deepEqual(calcularCuentaRepartidor({ pedidos: [ejemplo()], entregasCentavos: [] }), {
    pedidosEntregados: 1,
    pedidosActivos: 0,
    gananciaCentavos: 2700,
    comisionGeneradaCentavos: 300,
    comisionEntregadaCentavos: 0,
    descuentosCentavos: 0,
    pagosRecibidosCentavos: 0,
    pendienteCentavos: 300,
    capitalUsadoCentavos: 0,
  });
});

test("cuenta: el capital usado es solo la comida de RECOGIDO y las entregas bajan lo pendiente", () => {
  const pedidos = ["ENTREGADO", "ENTREGADO", "RECOGIDO", "ASIGNADO", "CANCELADO"].map((estado, i) => ejemplo({ id: i, estado }));
  const cuenta = calcularCuentaRepartidor({ pedidos, entregasCentavos: [100, 250] });
  assert.equal(cuenta.capitalUsadoCentavos, 30000);
  assert.equal(cuenta.pedidosActivos, 2);
  assert.equal(cuenta.gananciaCentavos, 5400);
  assert.equal(cuenta.comisionEntregadaCentavos, 350);
  assert.equal(cuenta.pendienteCentavos, 250);
});

test("cuenta: una comisión de envío negativa deja saldo a favor del repartidor", () => {
  const pedido = ejemplo({ tarifaClienteCentavos: 1000, pagoRepartidorCentavos: 1500, comisionEnvioCentavos: -500 });
  assert.equal(calcularCuentaRepartidor({ pedidos: [pedido], entregasCentavos: [] }).pendienteCentavos, -500);
});

test("reporte del ejemplo de $300 a 2 km: utilidad de $33", () => {
  assert.deepEqual(calcularReporte({ pedidos: [ejemplo()], reclamosCentavos: [] }), {
    pedidosEntregados: 1,
    canceladosCobrados: 0,
    ventasCentavos: 30000,
    comisionesRestauranteCentavos: 3000,
    comisionesEnvioCentavos: 300,
    reclamosAprobados: 0,
    reclamosAprobadosCentavos: 0,
    comisionesProcesadorCentavos: 0,
    perdidasCancelacionCentavos: 0,
    utilidadCentavos: 3300,
  });
});

test("reporte: solo cuenta ENTREGADO y los reclamos pueden dejar la utilidad negativa", () => {
  const r = calcularReporte({ pedidos: [ejemplo(), ejemplo({ estado: "CANCELADO" })], reclamosCentavos: [1050, 3000] });
  assert.equal(r.ventasCentavos, 30000);
  assert.equal(r.reclamosAprobadosCentavos, 4050);
  assert.equal(r.utilidadCentavos, -750);
});

test("rechaza montos que no son centavos enteros", () => {
  for (const monto of [10.5, -1, "100", NaN]) {
    assert.throws(() => calcularCuentaRepartidor({ pedidos: [], entregasCentavos: [monto] }), TypeError);
    assert.throws(() => calcularReporte({ pedidos: [], reclamosCentavos: [monto] }), TypeError);
  }
});
