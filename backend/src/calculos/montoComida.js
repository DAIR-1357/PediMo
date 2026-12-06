// Monto de la comida a partir de los productos del pedido. Función pura, en centavos enteros.

/** @param {Array<{precioCentavos:number, cantidad:number}>} productos */
function calcularMontoComida(productos) {
  if (!Array.isArray(productos) || productos.length === 0) throw new TypeError("El pedido necesita al menos un producto");
  return productos.reduce((total, { precioCentavos, cantidad }, i) => {
    if (!Number.isSafeInteger(precioCentavos) || precioCentavos < 0) {
      throw new TypeError(`Producto ${i + 1}: el precio debe ser un entero de centavos no negativo`);
    }
    if (!Number.isSafeInteger(cantidad) || cantidad <= 0) {
      throw new TypeError(`Producto ${i + 1}: la cantidad debe ser un entero positivo`);
    }
    const suma = total + precioCentavos * cantidad;
    if (!Number.isSafeInteger(suma)) throw new RangeError("Monto de la comida fuera de rango");
    return suma;
  }, 0);
}

module.exports = { calcularMontoComida };
