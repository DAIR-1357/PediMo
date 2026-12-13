const { test } = require("node:test");
const assert = require("node:assert/strict");
const { costoMaximoCupon, descuentoCupon, estadoCupon, razonSinCupon } = require("../../src/calculos/cupon");
const { calcularCierreDia } = require("../../src/calculos/cierre");
const { repartirCancelacion } = require("../../src/calculos/cancelacion");
const { calcularCuentaRepartidor, calcularReporte } = require("../../src/calculos/reporte");

const dia = (d) => new Date(`2026-12-${d}T00:00:00Z`);
const CUPON = { activo: true, inicio: dia("10"), fin: dia("20"), usosTotales: 5, usosPorCliente: 1, minimoCentavos: 10000 };
const PEDIDO = { montoComidaCentavos: 24000, tarifaClienteCentavos: 3000 };

test("descuentoCupon: cubre como máximo productos y envío; el de envío gratis, solo el envío", () => {
  assert.equal(descuentoCupon({ tipo: "MONTO", montoCentavos: 5000, ...PEDIDO }), 5000);
  assert.equal(descuentoCupon({ tipo: "MONTO", montoCentavos: 50000, ...PEDIDO }), 27000);
  assert.equal(descuentoCupon({ tipo: "ENVIO_GRATIS", montoCentavos: null, ...PEDIDO }), 3000);
  for (const montoCentavos of [10.5, -1, "100", null]) assert.throws(() => descuentoCupon({ tipo: "MONTO", montoCentavos, ...PEDIDO }), TypeError);
  assert.throws(() => descuentoCupon({ tipo: "OTRO", montoCentavos: 1, ...PEDIDO }), TypeError);
});

test("costoMaximoCupon: cantidad o tarifa más alta por sus usos", () => {
  assert.equal(costoMaximoCupon({ tipo: "MONTO", montoCentavos: 5000, usosTotales: 20, tarifaMayorCentavos: 4500 }), 100000);
  assert.equal(costoMaximoCupon({ tipo: "ENVIO_GRATIS", montoCentavos: null, usosTotales: 20, tarifaMayorCentavos: 4500 }), 90000);
});

test("estadoCupon: vale desde el primer día y todo el último", () => {
  const estado = (hoy, usados = 0, cambios = {}) => estadoCupon({ ...CUPON, ...cambios }, { hoy: dia(hoy), usados });
  assert.deepEqual(["09", "10", "20", "21"].map((d) => estado(d)), ["PROGRAMADO", "VIGENTE", "VIGENTE", "TERMINADO"]);
  assert.equal(estado("12", 5), "AGOTADO");
  assert.equal(estado("12", 0, { activo: false }), "PAUSADO");
});

test("razonSinCupon: vigencia, usos y mínimo", () => {
  const razon = (cambios = {}) => razonSinCupon(CUPON, { hoy: dia("12"), usados: 0, usadosCliente: 0, subtotalCentavos: 10000, ...cambios });
  assert.equal(razon(), null);
  assert.equal(razon({ hoy: dia("21") }), "NO_VIGENTE");
  assert.equal(razon({ usados: 5 }), "AGOTADO");
  assert.equal(razon({ usadosCliente: 1 }), "USADO");
  assert.equal(razon({ subtotalCentavos: 9999 }), "MINIMO");
});

// $240 a 2 km: envío $30, cuota $5, propina $10, prioridad $10 y cupón de $50. El cliente paga $245.
const COMPLETO = {
  estado: "ENTREGADO", causaCancelacion: null, descuentoCentavos: null, pagadoConTarjeta: false,
  ...PEDIDO, comisionCentavos: 2400, comisionEnvioCentavos: 300, pagoRepartidorCentavos: 2700,
  cuotaServicioCentavos: 500, propinaCentavos: 1000, cargoPrioridadCentavos: 1000, descuentoCuponCentavos: 5000,
};

test("cierre: en efectivo Pedimo repone el cupón; con tarjeta el cupón no toca al repartidor", () => {
  const cierre = (pagadoConTarjeta, totalCobradoCentavos) => calcularCierreDia([{ ...COMPLETO, pagadoConTarjeta, totalCobradoCentavos }]);
  const efectivo = cierre(false, 24500);
  assert.deepEqual(efectivo, { efectivoAEntregarCentavos: -4200, gananciasCentavos: 4700, totalCobradoCentavos: 24500 });
  // Cobró $245, pagó $240 y Pedimo le abona $42: le quedan sus $47.
  assert.equal(24500 - 24000 - efectivo.efectivoAEntregarCentavos, 4700);
  assert.deepEqual(cierre(true, 0), { efectivoAEntregarCentavos: -4700, gananciasCentavos: 4700, totalCobradoCentavos: 0 });
});

test("reporte: los cupones bajan la utilidad, y las partes suman lo que pagó el cliente", () => {
  for (const pagadoConTarjeta of [false, true]) {
    const cuenta = calcularCuentaRepartidor({ pedidos: [{ ...COMPLETO, pagadoConTarjeta }], entregasCentavos: [] });
    const r = calcularReporte({ pedidos: [{ ...COMPLETO, pagadoConTarjeta }], reclamosCentavos: [] });
    assert.deepEqual([r.comisionesEnvioCentavos, r.cuponesCentavos, r.utilidadCentavos], [300, 5000, -1800]);
    assert.equal(r.ventasCentavos - r.comisionesRestauranteCentavos + cuenta.gananciaCentavos + r.utilidadCentavos, 24500);
  }
});

test("cancelado con tarjeta: se devuelve lo que pagó con cupón; por causa del cliente el repartidor cobra su prioridad", () => {
  const porRepartidor = repartirCancelacion({ causa: "REPARTIDOR", ...COMPLETO });
  assert.equal(porRepartidor.devolucionClienteCentavos, 24500);
  const porCliente = repartirCancelacion({ causa: "CLIENTE", ...COMPLETO });
  assert.deepEqual([porCliente.devolucionClienteCentavos, porCliente.pagoRepartidorCentavos], [0, 4700]);
  const cupones = (causaCancelacion) =>
    calcularReporte({ pedidos: [{ ...COMPLETO, pagadoConTarjeta: true, estado: "CANCELADO", causaCancelacion }], reclamosCentavos: [] }).cuponesCentavos;
  assert.deepEqual([cupones("CLIENTE"), cupones("SIN_RESPONSABLE")], [5000, 0]); // si se devolvió, no costó nada
});
