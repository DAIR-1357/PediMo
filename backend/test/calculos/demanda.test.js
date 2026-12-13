const test = require("node:test");
const assert = require("node:assert/strict");
const { calcularHoras, MINIMO_PEDIDOS, nivelNegocio } = require("../../src/calculos/demanda");

const varios = (cuantos, dia, hora) => Array.from({ length: cuantos }, () => ({ dia, hora }));

test("calcularHoras: con menos de 30 pedidos no hay datos suficientes", () => {
  assert.equal(calcularHoras([]), null);
  assert.equal(calcularHoras(varios(MINIMO_PEDIDOS - 1, 5, 20)), null);
  assert.notEqual(calcularHoras(varios(MINIMO_PEDIDOS, 5, 20)), null);
});

test("calcularHoras: niveles por tercios de la hora más alta, sin cantidades", () => {
  const dias = calcularHoras([...varios(18, 5, 20), ...varios(12, 5, 19), ...varios(6, 6, 14), ...varios(5, 0, 9)]);
  assert.equal(dias.length, 7);
  assert.deepEqual(dias[5], { dia: 5, horas: [{ hora: 19, nivel: "ALTA" }, { hora: 20, nivel: "ALTA" }] });
  assert.deepEqual(dias[6].horas, [{ hora: 14, nivel: "MEDIA" }]);
  assert.deepEqual(dias[0].horas, [{ hora: 9, nivel: "BAJA" }]);
  assert.deepEqual(dias[1].horas, []);
  assert.throws(() => calcularHoras(varios(30, 7, 0)), RangeError);
});

test("nivelNegocio: alta desde 3 pedidos", () => {
  assert.equal(nivelNegocio(2), "NORMAL");
  assert.equal(nivelNegocio(3), "ALTA");
});
