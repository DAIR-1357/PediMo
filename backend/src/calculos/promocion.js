// Promociones del negocio: descuento por porcentaje en la app. Funciones puras, en centavos enteros.
// No se acumulan: en cada producto gana la mayor. Las paga el negocio, así que su comisión se calcula ya con descuento.

const { aplicarPorcentaje } = require("./dinero");

const PORCENTAJE_MINIMO = 5;
const PORCENTAJE_MAXIMO = 70;

/** Precio rebajado de una unidad. El descuento se redondea al centavo, medio hacia arriba. */
function precioConDescuento(precioCentavos, porcentaje) {
  if (!Number.isSafeInteger(precioCentavos) || precioCentavos < 0) {
    throw new TypeError(`El precio debe ser un entero de centavos no negativo (recibido: ${precioCentavos})`);
  }
  if (!Number.isInteger(porcentaje) || porcentaje < PORCENTAJE_MINIMO || porcentaje > PORCENTAJE_MAXIMO) {
    throw new RangeError(`El porcentaje debe ser un entero de ${PORCENTAJE_MINIMO} a ${PORCENTAJE_MAXIMO} (recibido: ${porcentaje})`);
  }
  return precioCentavos - aplicarPorcentaje(precioCentavos, porcentaje * 100);
}

/**
 * Precio de un producto con las promociones vigentes de su negocio.
 * @param promociones [{ porcentaje, todoElMenu, productoIds: number[] }]
 * @returns {{ precioCentavos:number, precioListaCentavos:number|null, descuentoPorcentaje:number|null }}
 *   precioListaCentavos: el precio sin descuento; null si no tiene promoción
 */
function precioVigente({ productoId, precioCentavos }, promociones) {
  const porcentajes = promociones.filter((p) => p.todoElMenu || p.productoIds.includes(productoId)).map((p) => p.porcentaje);
  const sinPromocion = { precioCentavos, precioListaCentavos: null, descuentoPorcentaje: null };
  if (porcentajes.length === 0) return sinPromocion;
  const porcentaje = Math.max(...porcentajes);
  const rebajado = precioConDescuento(precioCentavos, porcentaje);
  // En un precio de centavos el redondeo puede dejarlo igual.
  if (rebajado === precioCentavos) return sinPromocion;
  return { precioCentavos: rebajado, precioListaCentavos: precioCentavos, descuentoPorcentaje: porcentaje };
}

/** Lo que se ahorró el cliente en los productos. @param productos [{ precioCentavos, precioListaCentavos, cantidad }] */
function sumarDescuento(productos) {
  return productos.reduce((total, { precioCentavos, precioListaCentavos, cantidad }) => {
    const ahorro = precioListaCentavos === null ? 0 : precioListaCentavos - precioCentavos;
    const suma = total + ahorro * cantidad;
    if (!Number.isSafeInteger(suma) || ahorro < 0) throw new RangeError("Descuento fuera de rango");
    return suma;
  }, 0);
}

/**
 * Lo que se anuncia del negocio, o null. La mayor promoción, y si vale en todo el menú.
 * @returns {{ porcentaje:number, todoElMenu:boolean }|null}
 */
function resumirPromociones(promociones) {
  if (promociones.length === 0) return null;
  const porcentaje = Math.max(...promociones.map((p) => p.porcentaje));
  return { porcentaje, todoElMenu: promociones.some((p) => p.todoElMenu && p.porcentaje === porcentaje) };
}

module.exports = { PORCENTAJE_MINIMO, PORCENTAJE_MAXIMO, precioConDescuento, precioVigente, sumarDescuento, resumirPromociones };
