// Carrito del cliente, de un solo negocio. Se guarda en el teléfono y sirve sin cuenta.
// Los precios son los que se vieron en el menú: lo que se paga lo calcula siempre el servidor al cotizar.

const LLAVE = 'pedimo.carrito'
export const MAX_CANTIDAD = 100 // el servidor lo vuelve a validar
export const CARRITO_VACIO = Object.freeze({ negocio: null, productos: [] })

const esProducto = (p) =>
  Number.isInteger(p?.id) && typeof p.nombre === 'string' && Number.isSafeInteger(p.precioCentavos) &&
  (p.precioListaCentavos == null || Number.isSafeInteger(p.precioListaCentavos)) && Number.isInteger(p.cantidad) && p.cantidad > 0 && typeof p.notas === 'string'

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

export const cantidadDe = (carrito, productoId) => carrito.productos.find((p) => p.id === productoId)?.cantidad ?? 0
export const contarProductos = (carrito) => carrito.productos.reduce((total, p) => total + p.cantidad, 0)
export const subtotalCentavos = (carrito) => carrito.productos.reduce((total, p) => total + p.precioCentavos * p.cantidad, 0)

/** Lo que bajan las promociones. Uno guardado antes de ellas no trae precioListaCentavos. */
export const ahorroCentavos = (carrito) =>
  carrito.productos.reduce((total, p) => total + (p.precioListaCentavos ? p.precioListaCentavos - p.precioCentavos : 0) * p.cantidad, 0)

/** El carrito ya tiene productos de otro negocio: agregar este lo vaciaría. */
export const esDeOtroNegocio = (carrito, negocioId) => carrito.negocio !== null && carrito.negocio.id !== negocioId

/** Cambia la cantidad de un producto que ya está. Con 0 lo quita. */
export function cambiarCantidad(carrito, productoId, cantidad) {
  const final = Math.min(MAX_CANTIDAD, Math.max(0, cantidad))
  const productos = carrito.productos.map((p) => (p.id === productoId ? { ...p, cantidad: final } : p)).filter((p) => p.cantidad > 0)
  return productos.length === 0 ? CARRITO_VACIO : { ...carrito, productos }
}

/** Suma uno. Si el carrito es de otro negocio, empieza de nuevo: quien llama ya lo confirmó. */
export function agregar(carrito, { id, nombre }, producto) {
  const base = esDeOtroNegocio(carrito, id) ? CARRITO_VACIO : carrito
  const actual = cantidadDe(base, producto.id)
  if (actual > 0) return cambiarCantidad(base, producto.id, actual + 1)
  const { id: productoId, nombre: nombreProducto, precioCentavos, precioListaCentavos = null } = producto
  const nuevo = { id: productoId, nombre: nombreProducto, precioCentavos, precioListaCentavos, cantidad: 1, notas: '' }
  return { negocio: { id, nombre }, productos: [...base.productos, nuevo] }
}

export const cambiarNotas = (carrito, productoId, notas) => ({
  ...carrito,
  productos: carrito.productos.map((p) => (p.id === productoId ? { ...p, notas } : p)),
})

/** Formato de POST /cotizar y /pedidos. Los precios no se mandan. */
export const paraServidor = (carrito) =>
  carrito.productos.map(({ id, cantidad, notas }) => ({ productoId: id, cantidad, ...(notas.trim() ? { notas: notas.trim() } : {}) }))
