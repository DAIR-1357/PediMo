const { test } = require("node:test");
const assert = require("node:assert/strict");
const { precioConDescuento, precioVigente, sumarDescuento, resumirPromociones } = require("../../src/calculos/promocion");
const { calcularPedido } = require("../../src/calculos/pedido");
const { aPesos } = require("../../src/calculos/dinero");

const promo = (porcentaje, productoIds = null) => ({ porcentaje, todoElMenu: productoIds === null, productoIds: productoIds ?? [] });

test("el pedido de $300 del documento con 20%: el cliente paga $240 de productos y el negocio $24 de comisión", () => {
  assert.equal(precioConDescuento(30000, 20), 24000);
  const montos = calcularPedido({
    tramos: [{ hastaKm: "2.00", tarifaCliente: "30.00" }],
    comisionRestaurantePorcentaje: "10.00",
    comisionEnvioPorcentaje: "10.00",
    pagoMinimo: "15.00",
    montoComida: aPesos(24000),
    distanciaKm: "2.00",
  });
  assert.deepEqual([montos.comisionRestaurante, montos.pagoRepartidor, montos.comisionEnvio, montos.totalCliente], [2400, 2700, 300, 27000]);
});

test("el descuento se redondea por unidad, medio centavo hacia arriba", () => {
  assert.equal(precioConDescuento(1550, 15), 1317); // 232.5 → 233
  assert.equal(precioConDescuento(1999, 33), 1339); // 659.67 → 660
  assert.equal(precioConDescuento(0, 50), 0);
});

test("porcentaje o precio inválidos: error", () => {
  for (const p of [4, 71, 10.5, "20", NaN]) assert.throws(() => precioConDescuento(1000, p), RangeError);
  for (const c of [-1, 10.5, "1000"]) assert.throws(() => precioConDescuento(c, 20), TypeError);
});

test("no se acumulan: gana la mayor que aplica a cada producto", () => {
  const promociones = [promo(10), promo(30, [1]), promo(50, [9])];
  assert.deepEqual(precioVigente({ productoId: 1, precioCentavos: 10000 }, promociones), { precioCentavos: 7000, precioListaCentavos: 10000, descuentoPorcentaje: 30 });
  assert.equal(precioVigente({ productoId: 2, precioCentavos: 10000 }, promociones).precioCentavos, 9000);
  const sin = { precioCentavos: 10000, precioListaCentavos: null, descuentoPorcentaje: null };
  assert.deepEqual(precioVigente({ productoId: 2, precioCentavos: 10000 }, [promo(30, [1])]), sin);
  // Un centavo con 5%: el redondeo no lo baja, así que no se anuncia como rebajado.
  assert.equal(precioVigente({ productoId: 1, precioCentavos: 1 }, [promo(5)]).precioListaCentavos, null);
});

test("sumarDescuento y resumirPromociones", () => {
  assert.equal(sumarDescuento([{ precioCentavos: 7000, precioListaCentavos: 10000, cantidad: 2 }, { precioCentavos: 500, precioListaCentavos: null, cantidad: 3 }]), 6000);
  assert.throws(() => sumarDescuento([{ precioCentavos: 2, precioListaCentavos: 1, cantidad: 1 }]), RangeError);
  assert.equal(resumirPromociones([]), null);
  assert.deepEqual(resumirPromociones([promo(10), promo(30, [1])]), { porcentaje: 30, todoElMenu: false });
  assert.deepEqual(resumirPromociones([promo(30), promo(30, [1])]), { porcentaje: 30, todoElMenu: true });
});
