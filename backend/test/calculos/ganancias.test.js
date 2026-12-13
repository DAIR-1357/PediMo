const { test } = require("node:test");
const assert = require("node:assert/strict");
const { calcularGanancias } = require("../../src/calculos/ganancias");
const { clabeValida, leerClabe, leerTarjeta } = require("../../src/cuentasBancarias");

const DIAS = ["2026-12-14", "2026-12-15"];
const pedido = (id, dia, extra = {}) => ({ id, dia, estado: "ENTREGADO", causaCancelacion: null, pagoRepartidorCentavos: 2700, propinaCentavos: 0, cargoPrioridadCentavos: 0, ...extra });

test("calcularGanancias: suma por día y semana, separa propina y prioridad, y cuenta los cancelados que sí cobra", () => {
  const { total, dias, pedidos } = calcularGanancias(
    [
      pedido(1, DIAS[0], { propinaCentavos: 1500, cargoPrioridadCentavos: 1000 }),
      pedido(2, DIAS[0], { estado: "CANCELADO", causaCancelacion: "CLIENTE" }),
      pedido(3, DIAS[0], { estado: "CANCELADO", causaCancelacion: "REPARTIDOR" }),
      pedido(4, DIAS[0], { estado: "CANCELADO" }),
    ],
    DIAS
  );
  assert.deepEqual(total, { pedidos: 2, enviosCentavos: 5400, propinasCentavos: 1500, prioridadCentavos: 1000, totalCentavos: 7900, bonosCentavos: 0 });
  const { bonosCentavos, ...delDia } = total;
  assert.deepEqual([dias[0], bonosCentavos], [{ dia: DIAS[0], ...delDia }, 0]);
  assert.equal(dias[1].totalCentavos, 0);
  // El bono es de la semana: suma al total y no a un día.
  assert.deepEqual(calcularGanancias([], DIAS, [10000]).total.totalCentavos, 10000);
  assert.deepEqual(pedidos.map((p) => [p.id, p.totalCentavos]), [[1, 5200], [2, 2700]]);
});

test("calcularGanancias: rechaza montos con decimales y días de otra semana", () => {
  assert.throws(() => calcularGanancias([pedido(1, DIAS[0], { propinaCentavos: 0.5 })], DIAS), TypeError);
  assert.throws(() => calcularGanancias([pedido(1, "2026-12-21")], DIAS), RangeError);
});

test("CLABE y tarjeta: solo pasan con su dígito de control", () => {
  assert.equal(leerClabe("0321 8000 0118 3597 19"), "032180000118359719");
  assert.equal(clabeValida("032180000118359718"), false);
  assert.equal(clabeValida("0".repeat(18)), false);
  assert.throws(() => leerClabe("123"), /18 dígitos/);
  assert.equal(leerTarjeta("4111-1111-1111-1111"), "4111111111111111");
  assert.throws(() => leerTarjeta("4111111111111112"), /no es correcto/);
});
