const { test } = require("node:test");
const assert = require("node:assert/strict");
const { analizarSemana } = require("../../src/calculos/analisis");

const pedido = (montoComidaCentavos, hora, productos = [], datos = {}) => ({ estado: "ENTREGADO", montoComidaCentavos, hora, sinRespuesta: false, productos, ...datos });
const producto = (nombre, cantidad, precioCentavos) => ({ nombre, cantidad, precioCentavos });

test("sin pedidos no divide entre cero", () => {
  assert.deepEqual(analizarSemana([]), { pedidos: 0, ventasCentavos: 0, promedioCentavos: null, rechazados: 0, sinRespuesta: 0, masVendidos: [], horas: [] });
});

test("suma por producto, ordena las horas y redondea el promedio a centavos enteros", () => {
  const r = analizarSemana([
    pedido(10000, 14, [producto("Taco", 4, 2000), producto("Agua", 1, 2000)]),
    pedido(5000, 14, [producto("Taco", 1, 1500), producto("Pozole", 5, 700)]),
    pedido(5001, 9, [producto("Agua", 1, 5001)]),
    pedido(99999, 20, [producto("Taco", 50, 2000)], { estado: "RECHAZADO", sinRespuesta: true }),
    pedido(1, 20, [], { estado: "RECHAZADO" }),
  ]);
  assert.deepEqual([r.pedidos, r.ventasCentavos, r.promedioCentavos, r.rechazados, r.sinRespuesta], [3, 20001, 6667, 2, 1]);
  assert.deepEqual(r.masVendidos, [
    { nombre: "Taco", cantidad: 5, importeCentavos: 9500 }, { nombre: "Pozole", cantidad: 5, importeCentavos: 3500 }, { nombre: "Agua", cantidad: 2, importeCentavos: 7001 },
  ]);
  assert.deepEqual(r.horas, [{ hora: 14, pedidos: 2 }, { hora: 9, pedidos: 1 }]);
});

test("solo los 10 más vendidos y las 3 horas con más pedidos", () => {
  const r = analizarSemana(Array.from({ length: 12 }, (_, i) => pedido(100, i, [producto(`P${i}`, i + 1, 100)])));
  assert.deepEqual([r.masVendidos.length, r.masVendidos[0].nombre, r.horas.length], [10, "P11", 3]);
});
