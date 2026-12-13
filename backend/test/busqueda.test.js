const { test } = require("node:test");
const assert = require("node:assert/strict");
const { buscarEn, distancia, normalizar } = require("../src/busqueda");

const lista = (...nombres) => nombres.map((n) => (typeof n === "string" ? { nombre: n, otros: [] } : n));
const buscar = (texto, ...nombres) => buscarEn(texto, lista(...nombres))[0].map((e) => e.nombre);

test("normalizar y distancia", () => {
  assert.equal(normalizar("Café PIÑA"), "cafe pina");
  assert.deepEqual([distancia("pizza", "pizza"), distancia("piza", "pizza"), distancia("", "ab"), distancia("queso", "hueso")], [0, 1, 2, 1]);
});

test("sin importar acentos, mayúsculas ni plurales", () => {
  assert.deepEqual(buscar("cafe", "Café de olla", "Té"), ["Café de olla"]);
  assert.deepEqual(buscar("CAFÉ", "cafe"), ["cafe"]);
  assert.deepEqual(buscar("tacos", "Taco de pastor", "Torta"), ["Taco de pastor"]);
  assert.deepEqual(buscar("panes", "Pan dulce"), ["Pan dulce"]);
});

test("perdona errores pequeños: uno desde 4 letras y dos desde 8", () => {
  assert.deepEqual(buscar("hamburgesa", "Hamburguesa doble", "Pizza"), ["Hamburguesa doble"]);
  assert.deepEqual(buscar("amburgesa", "Hamburguesa"), ["Hamburguesa"]);
  assert.deepEqual(buscar("piza", "Pizza", "Pozole"), ["Pizza"]);
  assert.deepEqual(buscar("hambirgu", "Hamburguesa"), ["Hamburguesa"], "a medio escribir");
  assert.deepEqual(buscar("sol", "Sal", "Sopa"), [], "las cortas no aceptan errores");
  assert.deepEqual(buscar("pizza", "Pozole"), []);
});

test("lo exacto va primero, y con una buena coincidencia no salen las parecidas", () => {
  const conDescripcion = { nombre: "Combo", otros: ["Con queso"] };
  assert.deepEqual(buscar("queso", conDescripcion, "Quesos finos", "Queso", "Hueso"), ["Queso", "Quesos finos", "Combo"]);
  const [negocios, productos] = buscarEn("queso", lista("Hueso"), lista("Queso"));
  assert.deepEqual([negocios.length, productos.length], [0, 1], "cuenta entre todas las listas");
});

test("deben estar todas las palabras; 'de' no cuenta; sin letras no encuentra nada", () => {
  assert.deepEqual(buscar("torta de jamon", "Torta de jamón", "Torta de pollo", "Jamón"), ["Torta de jamón"]);
  assert.deepEqual(buscar("  ¿? ", "Torta"), []);
  assert.deepEqual(buscarEn("farmacia", [{ nombre: "San José", otros: ["Farmacia"] }, { nombre: "Fonda", otros: [null] }])[0].map((e) => e.nombre), ["San José"]);
});
