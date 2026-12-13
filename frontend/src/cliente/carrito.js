// Carrito del cliente, de un solo negocio. Se guarda en el teléfono y sirve sin cuenta.
// Los precios son los que se vieron en el menú: lo que se paga lo calcula siempre el servidor al cotizar.

import { sumarExtras } from '../opciones.js'

const LLAVE = 'pedimo.carrito'
export const MAX_CANTIDAD = 100 // el servidor lo vuelve a validar
export const CARRITO_VACIO = Object.freeze({ negocio: null, productos: [] })

const esOpcion = (o) =>
  Number.isInteger(o?.id) && typeof o.grupo === 'string' && typeof o.nombre === 'string' && Number.isSafeInteger(o.precioExtraCentavos)

const esProducto = (p) =>
  Number.isInteger(p?.id) && typeof p.nombre === 'string' && Number.isSafeInteger(p.precioCentavos) &&
  (p.precioListaCentavos == null || Number.isSafeInteger(p.precioListaCentavos)) && Number.isInteger(p.cantidad) && p.cantidad > 0 && typeof p.notas === 'string' &&
  (p.opciones === undefined || (Array.isArray(p.opciones) && p.opciones.every(esOpcion)))

export function leerCarrito(almacenamiento = globalThis.localStorage) {
  try {
    const { negocio, productos } = JSON.parse(almacenamiento.getItem(LLAVE))
    const valido = Number.isInteger(negocio?.id) && typeof negocio.nombre === 'string' && productos.length > 0 && productos.every(esProducto)
    return valido ? { negocio, productos } : CARRITO_VACIO
  } catch {
    return CARRITO_VACIO
  }
}

export function guardarCarrito(carrito, almacenamiento = globalThis.localStorage) {
  almacenamiento.setItem(LLAVE, JSON.stringify(carrito))
}

/**
 * Identifica un renglón: el mismo producto con otras opciones es otro renglón.
 * Uno guardado antes de las opciones no las trae.
 */
export const claveDe = ({ id, opciones = [] }) => [id, ...opciones.map((o) => o.id).sort((a, b) => a - b)].join('-')

/** Cuántos lleva de un producto, sumando todos sus renglones. */
export const cantidadDe = (carrito, productoId) => carrito.productos.reduce((total, p) => total + (p.id === productoId ? p.cantidad : 0), 0)
export const contarProductos = (carrito) => carrito.productos.reduce((total, p) => total + p.cantidad, 0)
export const subtotalCentavos = (carrito) => carrito.productos.reduce((total, p) => total + p.precioCentavos * p.cantidad, 0)

/** Lo que bajan las promociones. Uno guardado antes de ellas no trae precioListaCentavos. */
export const ahorroCentavos = (carrito) =>
  carrito.productos.reduce((total, p) => total + (p.precioListaCentavos ? p.precioListaCentavos - p.precioCentavos : 0) * p.cantidad, 0)

/** El carrito ya tiene productos de otro negocio: agregar este lo vaciaría. */
export const esDeOtroNegocio = (carrito, negocioId) => carrito.negocio !== null && carrito.negocio.id !== negocioId

/** Cambia la cantidad de un renglón que ya está. Con 0 lo quita. @param clave de claveDe() */
export function cambiarCantidad(carrito, clave, cantidad) {
  const final = Math.min(MAX_CANTIDAD, Math.max(0, cantidad))
  const productos = carrito.productos.map((p) => (claveDe(p) === clave ? { ...p, cantidad: final } : p)).filter((p) => p.cantidad > 0)
  return productos.length === 0 ? CARRITO_VACIO : { ...carrito, productos }
}

/**
 * Suma uno. Si el carrito es de otro negocio, empieza de nuevo: quien llama ya lo confirmó.
 * @param opciones de detallarOpciones(); su precio se suma al del producto
 */
export function agregar(carrito, { id, nombre }, producto, opciones = []) {
  const base = esDeOtroNegocio(carrito, id) ? CARRITO_VACIO : carrito
  const clave = claveDe({ id: producto.id, opciones })
  const actual = base.productos.find((p) => claveDe(p) === clave)
  if (actual) return cambiarCantidad(base, clave, actual.cantidad + 1)
  const extra = sumarExtras(opciones)
  const { id: productoId, nombre: nombreProducto, precioCentavos, precioListaCentavos = null } = producto
  const nuevo = {
    id: productoId,
    nombre: nombreProducto,
    precioCentavos: precioCentavos + extra,
    precioListaCentavos: precioListaCentavos === null ? null : precioListaCentavos + extra,
    cantidad: 1,
    notas: '',
    opciones,
  }
  return { negocio: { id, nombre }, productos: [...base.productos, nuevo] }
}

export const cambiarNotas = (carrito, clave, notas) => ({
  ...carrito,
  productos: carrito.productos.map((p) => (claveDe(p) === clave ? { ...p, notas } : p)),
})

/** Formato de POST /cotizar y /pedidos. Los precios no se mandan. */
export const paraServidor = (carrito) =>
  carrito.productos.map(({ id, cantidad, notas, opciones = [] }) => ({
    productoId: id,
    cantidad,
    ...(notas.trim() ? { notas: notas.trim() } : {}),
    ...(opciones.length > 0 ? { opciones: opciones.map((o) => o.id) } : {}),
  }))
