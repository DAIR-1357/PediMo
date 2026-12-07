const { test } = require("node:test");
const assert = require("node:assert/strict");
const { montosPedido } = require("../../src/calculos/montosPedido");

// Ejemplo del documento: $300 a 2 km.
const PEDIDO = { montoComida: "300.00", tarifaCliente: "30.00", pagoRepartidor: "27.00", comisionEnvio: "3.00", pagadoAnticipado: false };

test("montosPedido: el cliente paga $330 al recibir", () => {
  assert.deepEqual(montosPedido(PEDIDO), {
    montoComidaCentavos: 30000,
    tarifaClienteCentavos: 3000,
    pagoRepartidorCentavos: 2700,
    comisionEnvioCentavos: 300,
    totalCobrarCentavos: 33000,
  });
});

test("montosPedido: con pago anticipado solo se cobra el envío", () => {
  assert.equal(montosPedido({ ...PEDIDO, pagadoAnticipado: true }).totalCobrarCentavos, 3000);
});
