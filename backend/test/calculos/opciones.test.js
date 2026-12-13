const test = require("node:test");
const assert = require("node:assert/strict");
const { ErrorOpciones, elegirOpciones, sumarExtras } = require("../../src/calculos/opciones");
const { precioVigente, sumarDescuento } = require("../../src/calculos/promocion");
const { calcularMontoComida } = require("../../src/calculos/montoComida");

const TAMANO = { nombre: "Tamaño", minimo: 1, maximo: 1, opciones: [{ id: 1, nombre: "Chica", precioExtraCentavos: 0 }, { id: 2, nombre: "Grande", precioExtraCentavos: 4000 }] };
const EXTRAS = { nombre: "Extras", minimo: 0, maximo: 2, opciones: [{ id: 3, nombre: "Queso", precioExtraCentavos: 1050 }, { id: 4, nombre: "Piña", precioExtraCentavos: 500 }, { id: 5, nombre: "Salsa", precioExtraCentavos: 0 }] };
const elegir = (...opcionIds) => elegirOpciones({ producto: "Pizza", grupos: [TAMANO, EXTRAS], opcionIds });

test("elegirOpciones: suma los extras y guarda grupo y nombre, en el orden del negocio", () => {
  const { opciones, extraCentavos } = elegir(3, 2);
  assert.equal(extraCentavos, 5050);
  assert.deepEqual(opciones.map((o) => [o.opcionId, o.grupo, o.nombre, o.precioExtraCentavos]), [[2, "Tamaño", "Grande", 4000], [3, "Extras", "Queso", 1050]]);
  assert.deepEqual(elegirOpciones({ producto: "Agua", grupos: [], opcionIds: [] }), { opciones: [], extraCentavos: 0 });
});

test("elegirOpciones: falta una obligatoria, hay de más o ya no existe", () => {
  assert.throws(() => elegir(3), { name: "ErrorOpciones", message: "Elige una opción de Tamaño en Pizza" });
  assert.throws(() => elegir(1, 2), /puedes elegir máximo 1/);
  assert.throws(() => elegir(1, 3, 4, 5), /puedes elegir máximo 2/);
  assert.throws(() => elegir(1, 99), (e) => e instanceof ErrorOpciones && /ya no está disponible/.test(e.message));
});

test("sumarExtras: el ejemplo de $300 sale de un producto de $250 con $50 de extras", () => {
  const precio = sumarExtras(precioVigente({ productoId: 1, precioCentavos: 25000 }, []), 5000);
  assert.deepEqual(precio, { precioCentavos: 30000, precioListaCentavos: null });
  assert.equal(calcularMontoComida([{ ...precio, cantidad: 1 }]), 30000);
  assert.throws(() => sumarExtras(precio, 0.5), TypeError);
});

test("sumarExtras: la promoción rebaja el producto, no los extras", () => {
  const base = precioVigente({ productoId: 1, precioCentavos: 10000 }, [{ porcentaje: 20, todoElMenu: true, productoIds: [] }]);
  const precio = sumarExtras(base, 4000);
  assert.deepEqual(precio, { precioCentavos: 12000, precioListaCentavos: 14000 });
  assert.equal(sumarDescuento([{ ...precio, cantidad: 2 }]), 4000);
});
