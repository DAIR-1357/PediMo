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
    bonosCentavos: 0,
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
    cuotasServicioCentavos: 0,
    cuponesCentavos: 0,
    reclamosAprobados: 0,
    reclamosAprobadosCentavos: 0,
    comisionesProcesadorCentavos: 0,
    perdidasCancelacionCentavos: 0,
    bonosCentavos: 0,
    compensacionesCentavos: 0,
    reembolsosCentavos: 0,
    utilidadCentavos: 3300,
  });
});

test("un bono baja lo que debe el repartidor y la utilidad; no cambia la ganancia de sus pedidos", () => {
  const cuenta = calcularCuentaRepartidor({ pedidos: [ejemplo()], entregasCentavos: [], bonosCentavos: [10000, 5000] });
  assert.deepEqual([cuenta.gananciaCentavos, cuenta.bonosCentavos, cuenta.pendienteCentavos], [2700, 15000, 300 - 15000]);
  assert.equal(calcularReporte({ pedidos: [ejemplo()], reclamosCentavos: [], bonosCentavos: [1000] }).utilidadCentavos, 2300);
  assert.throws(() => calcularCuentaRepartidor({ pedidos: [], entregasCentavos: [], bonosCentavos: [-1] }), TypeError);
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

// $240 en productos a 2 km, cuota de $5 y propina de $10: el cliente paga $285.
const conCuota = (cambios = {}) =>
  ejemplo({ montoComidaCentavos: 24000, comisionCentavos: 2400, cuotaServicioCentavos: 500, propinaCentavos: 1000, ...cambios });

test("cuota y propina en efectivo: gana $37 y debe entregar $8; las partes suman lo que pagó el cliente", () => {
  const cuenta = calcularCuentaRepartidor({ pedidos: [conCuota()], entregasCentavos: [] });
  assert.deepEqual([cuenta.gananciaCentavos, cuenta.pendienteCentavos], [3700, 800]);
  const r = calcularReporte({ pedidos: [conCuota()], reclamosCentavos: [] });
  assert.deepEqual([r.comisionesEnvioCentavos, r.cuotasServicioCentavos, r.utilidadCentavos], [300, 500, 3200]);
  const negocio = r.ventasCentavos - r.comisionesRestauranteCentavos;
  assert.equal(negocio + cuenta.gananciaCentavos + r.utilidadCentavos, 28500);
});

test("cuota y propina con tarjeta: Pedimo le debe $37 al repartidor y gana lo mismo", () => {
  const pedido = conCuota({ pagadoConTarjeta: true });
  assert.equal(calcularCuentaRepartidor({ pedidos: [{ ...pedido, montoComidaCentavos: 0 }], entregasCentavos: [] }).pendienteCentavos, -3700);
  assert.equal(calcularReporte({ pedidos: [pedido], reclamosCentavos: [] }).utilidadCentavos, 3200);
});

test("cuota: cancelado por causa del cliente se cobra completa; en las otras causas, no", () => {
  const utilidad = (causaCancelacion) =>
    calcularReporte({ pedidos: [conCuota({ estado: "CANCELADO", causaCancelacion })], reclamosCentavos: [] });
  assert.equal(utilidad("CLIENTE").utilidadCentavos, 3200);
  assert.deepEqual([utilidad("REPARTIDOR").cuotasServicioCentavos, utilidad("REPARTIDOR").utilidadCentavos], [0, 0]);
  assert.equal(utilidad("SIN_RESPONSABLE").utilidadCentavos, -21600);
});
