const { test } = require("node:test");
const assert = require("node:assert/strict");
const { montosPedido, totalCliente } = require("../../src/calculos/montosPedido");

// Ejemplo del documento: $300 a 2 km.
const PEDIDO = { montoComida: "300.00", tarifaCliente: "30.00", pagoRepartidor: "27.00", comisionEnvio: "3.00", cuotaServicio: "0.00", propina: "0.00", cargoPrioridad: "0.00", descuentoCupon: "0.00", saldoUsado: "0.00", pagadoAnticipado: false };

test("montosPedido: el cliente paga $330 al recibir", () => {
  assert.deepEqual(montosPedido(PEDIDO), {
    montoComidaCentavos: 30000,
    tarifaClienteCentavos: 3000,
    cuotaServicioCentavos: 0,
    propinaCentavos: 0,
    cargoPrioridadCentavos: 0,
    descuentoCuponCentavos: 0,
    saldoUsadoCentavos: 0,
    totalClienteCentavos: 33000,
    porPagarCentavos: 33000,
    pagoRepartidorCentavos: 2700,
    gananciaRepartidorCentavos: 2700,
    comisionEnvioCentavos: 300,
    totalCobrarCentavos: 33000,
  });
});

test("montosPedido: con pago anticipado solo se cobra el envío", () => {
  assert.equal(montosPedido({ ...PEDIDO, pagadoAnticipado: true }).totalCobrarCentavos, 3000);
});

// $240 en productos a 2 km, con cuota de $5 y propina de $10.
const DE_LA_APP = { ...PEDIDO, montoComida: "240.00", cuotaServicio: "5.00", propina: "10.00", metodoPago: "EFECTIVO" };

test("montosPedido: cuota y propina suman al total, y la propina es completa para el repartidor", () => {
  const m = montosPedido(DE_LA_APP);
  assert.deepEqual([m.totalClienteCentavos, m.totalCobrarCentavos, m.gananciaRepartidorCentavos], [28500, 28500, 3700]);
  const conTarjeta = montosPedido({ ...DE_LA_APP, metodoPago: "TARJETA" });
  assert.deepEqual([conTarjeta.totalClienteCentavos, conTarjeta.totalCobrarCentavos], [28500, 0]);
});

test("montosPedido: la prioridad es del repartidor y el cupón baja lo que paga el cliente, no lo que ganan", () => {
  const m = montosPedido({ ...DE_LA_APP, cargoPrioridad: "10.00", descuentoCupon: "50.00" });
  assert.deepEqual([m.totalClienteCentavos, m.totalCobrarCentavos, m.gananciaRepartidorCentavos, m.montoComidaCentavos], [24500, 24500, 4700, 24000]);
});

test("totalCliente: si falta un monto es un error, no cero", () => {
  assert.throws(() => totalCliente({ montoComidaCentavos: 100, tarifaClienteCentavos: 100, cuotaServicioCentavos: 5 }), TypeError);
});
