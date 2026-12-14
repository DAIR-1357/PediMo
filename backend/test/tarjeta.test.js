// Pedidos pagados con tarjeta: el repartidor no paga la comida ni cobra, Pedimo le paga la comida al negocio en el corte.
// Ejemplo del documento: $300 de comida a 2 km. Envío $30: repartidor $27, plataforma $3. Comisión del negocio $30.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { calcularNeto, sumarComidaTarjeta, calcularCorte } = require("../src/calculos/corte");
const { calcularCierreDia } = require("../src/calculos/cierre");
const { calcularCuentaRepartidor, calcularReporte } = require("../src/calculos/reporte");
const { montosPedido } = require("../src/calculos/montosPedido");

const EJEMPLO = {
  estado: "ENTREGADO",
  montoComidaCentavos: 30000,
  comisionCentavos: 3000,
  tarifaClienteCentavos: 3000,
  pagoRepartidorCentavos: 2700,
  comisionEnvioCentavos: 300,
};

test("montosPedido: con tarjeta el repartidor no cobra nada", () => {
  const p = { montoComida: "300", tarifaCliente: "30", pagoRepartidor: "27", comisionEnvio: "3", cuotaServicio: "0", propina: "0", cargoPrioridad: "0", descuentoCupon: "0", saldoUsado: "0", pagadoAnticipado: false };
  assert.equal(montosPedido({ ...p, metodoPago: "EFECTIVO" }).totalCobrarCentavos, 33000);
  assert.equal(montosPedido({ ...p, metodoPago: "TARJETA" }).totalCobrarCentavos, 0);
  assert.equal(montosPedido(p).totalCobrarCentavos, 33000, "pedidos anteriores, sin metodoPago");
});

/** Saldo anterior, compensaciones, cargos e impuestos: en 0 el corte es el de siempre. */
const SIN_EXTRAS = { saldoAnteriorCentavos: 0, compensacionesCentavos: 0, cargosCentavos: 0, ivaCentavos: 0, retencionIsrCentavos: 0, retencionIvaCentavos: 0 };

test("calcularNeto: comisión $30 y comida con tarjeta $300 → Pedimo paga $270 al negocio", () => {
  assert.deepEqual(calcularNeto({ comisionCentavos: 3000, comidaTarjetaCentavos: 30000 }), {
    ...SIN_EXTRAS, comisionCentavos: 3000, descuentosCentavos: 0, aPagarCentavos: 0, saldoAFavorCentavos: 0, comidaTarjetaCentavos: 30000, pagoAlNegocioCentavos: 27000,
  });
});

test("calcularNeto: sin tarjeta queda igual que antes", () => {
  assert.deepEqual(calcularNeto({ comisionCentavos: 3000 }), {
    ...SIN_EXTRAS, comisionCentavos: 3000, descuentosCentavos: 0, aPagarCentavos: 3000, saldoAFavorCentavos: 0, comidaTarjetaCentavos: 0, pagoAlNegocioCentavos: 0,
  });
  const conReclamo = calcularNeto({ comisionCentavos: 3000, descuentosCentavos: 5000 });
  assert.deepEqual([conReclamo.aPagarCentavos, conReclamo.saldoAFavorCentavos, conReclamo.pagoAlNegocioCentavos], [0, 2000, 0]);
});

test("calcularNeto: Pedimo paga como máximo la comida con tarjeta; el crédito de reclamos pasa al siguiente corte", () => {
  // Comisión 30, reclamo 50, tarjeta 100: neto −120 → paga 100, saldo 20.
  const r = calcularNeto({ comisionCentavos: 3000, descuentosCentavos: 5000, comidaTarjetaCentavos: 10000 });
  assert.deepEqual([r.aPagarCentavos, r.pagoAlNegocioCentavos, r.saldoAFavorCentavos], [0, 10000, 2000]);
  // Mucha comisión en efectivo y poca comida con tarjeta: el negocio sigue pagando, menos.
  const s = calcularNeto({ comisionCentavos: 9000, comidaTarjetaCentavos: 3000 });
  assert.deepEqual([s.aPagarCentavos, s.pagoAlNegocioCentavos, s.saldoAFavorCentavos], [6000, 0, 0]);
  assert.throws(() => calcularNeto({ comisionCentavos: 3000, comidaTarjetaCentavos: -1 }), TypeError);
});

test("calcularCorte: un pedido en efectivo y uno con tarjeta del ejemplo", () => {
  const corte = calcularCorte({ pedidos: [EJEMPLO, { ...EJEMPLO, pagadoConTarjeta: true }] });
  // Comisión 30 + 30 = 60; comida con tarjeta 300 → Pedimo paga 240.
  assert.equal(corte.comisionCentavos, 6000);
  assert.equal(corte.comidaTarjetaCentavos, 30000);
  assert.equal(corte.aPagarCentavos, 0);
  assert.equal(corte.pagoAlNegocioCentavos, 24000);
  assert.equal(sumarComidaTarjeta([{ ...EJEMPLO, estado: "CANCELADO", pagadoConTarjeta: true }]), 0, "solo entregados");
});

test("calcularCierreDia: con tarjeta, Pedimo le debe al repartidor sus $27", () => {
  const efectivo = { ...EJEMPLO, totalCobradoCentavos: 33000 };
  const tarjeta = { ...EJEMPLO, totalCobradoCentavos: 0, pagadoConTarjeta: true };
  assert.deepEqual(calcularCierreDia([tarjeta]), { efectivoAEntregarCentavos: -2700, gananciasCentavos: 2700, totalCobradoCentavos: 0 });
  assert.deepEqual(calcularCierreDia([efectivo, tarjeta]), { efectivoAEntregarCentavos: -2400, gananciasCentavos: 5400, totalCobradoCentavos: 33000 });
  assert.throws(() => calcularCierreDia([{ ...tarjeta, totalCobradoCentavos: 33000 }]), RangeError);
});

test("calcularCuentaRepartidor: el pedido con tarjeta no usa capital y deja saldo a su favor", () => {
  const cuenta = calcularCuentaRepartidor({
    pedidos: [
      { ...EJEMPLO, montoComidaCentavos: 0, pagadoConTarjeta: true },
      { ...EJEMPLO, estado: "RECOGIDO", montoComidaCentavos: 0, pagadoConTarjeta: true },
    ],
    entregasCentavos: [],
  });
  assert.equal(cuenta.pendienteCentavos, -2700);
  assert.equal(cuenta.gananciaCentavos, 2700);
  assert.equal(cuenta.capitalUsadoCentavos, 0);
});

test("calcularReporte: la comisión de envío cuenta igual con tarjeta y se resta la del procesador", () => {
  const r = calcularReporte({ pedidos: [EJEMPLO, { ...EJEMPLO, pagadoConTarjeta: true }], reclamosCentavos: [], procesadorCentavos: [1340] });
  assert.equal(r.comisionesEnvioCentavos, 600);
  assert.equal(r.comisionesProcesadorCentavos, 1340);
  assert.equal(r.utilidadCentavos, 6000 + 600 - 1340);
});
