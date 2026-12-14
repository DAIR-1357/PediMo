const { test } = require("node:test");
const assert = require("node:assert/strict");
const { repartirDevolucion, saldoAplicable } = require("../../src/calculos/saldo");
const { calcularCierreDia } = require("../../src/calculos/cierre");
const { montosPedido } = require("../../src/calculos/montosPedido");

test("el saldo cubre hasta el total en efectivo; con tarjeta siempre quedan $10 por cobrar", () => {
  const usar = (saldoCentavos, metodoPago, totalCentavos = 33500) => saldoAplicable({ saldoCentavos, totalCentavos, metodoPago });
  assert.deepEqual([usar(5000, "EFECTIVO"), usar(50000, "EFECTIVO"), usar(0, "EFECTIVO")], [5000, 33500, 0]);
  assert.deepEqual([usar(5000, "TARJETA"), usar(50000, "TARJETA"), usar(5000, "TARJETA", 800)], [5000, 32500, 0]);
  assert.throws(() => usar(-1, "EFECTIVO"), TypeError);
  assert.throws(() => usar(1.5, "EFECTIVO"), TypeError);
});

test("la devolución va primero a la tarjeta y lo demás al saldo", () => {
  assert.deepEqual(repartirDevolucion({ devolucionCentavos: 5000, tarjetaCentavos: 3000 }), { aTarjetaCentavos: 3000, aSaldoCentavos: 2000 });
  assert.deepEqual(repartirDevolucion({ devolucionCentavos: 5000, tarjetaCentavos: 9000 }), { aTarjetaCentavos: 5000, aSaldoCentavos: 0 });
});

test("en efectivo el repartidor cobra menos y Pedimo se lo abona; el total del pedido no cambia", () => {
  const p = {
    montoComida: "300", tarifaCliente: "30", pagoRepartidor: "27", comisionEnvio: "3", cuotaServicio: "5", propina: "0", cargoPrioridad: "0",
    descuentoCupon: "0", saldoUsado: "50", metodoPago: "EFECTIVO", pagadoAnticipado: false,
  };
  const m = montosPedido(p);
  assert.deepEqual([m.totalClienteCentavos, m.porPagarCentavos, m.totalCobrarCentavos, m.gananciaRepartidorCentavos], [33500, 28500, 28500, 2700]);
  const cierre = calcularCierreDia([{ ...m, totalCobradoCentavos: m.totalCobrarCentavos }]);
  assert.deepEqual(cierre, { efectivoAEntregarCentavos: 300 + 500 - 5000, gananciasCentavos: 2700, totalCobradoCentavos: 28500 });
  // Lo que cobró, menos lo que pagó al negocio y lo que entrega a Pedimo, es su ganancia.
  assert.equal(28500 - 30000 - cierre.efectivoAEntregarCentavos, 2700);
});
