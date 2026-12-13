// Volver a pedir: cruza un pedido anterior con el menú de hoy. Funciones puras.

import { contarElegidas, detallarOpciones } from '../opciones.js'
import { agregar, cambiarCantidad, cambiarNotas, CARRITO_VACIO, claveDe } from './carrito.js'

export const TERMINADOS = ['ENTREGADO', 'CANCELADO', 'RECHAZADO', 'DEVUELTO']

/** Las opciones de aquel día, si hoy se pueden elegir igual. null: hay que elegirlas otra vez. */
function opcionesDeHoy(grupos, anteriores = []) {
  const ids = anteriores.map((o) => o.opcionId)
  const opciones = detallarOpciones(grupos, ids)
  const completas = grupos.every((g) => {
    const n = contarElegidas(g, ids)
    return n >= g.minimo && n <= g.maximo
  })
  return completas && opciones.length === ids.length ? opciones : null
}

/**
 * @param productos los del pedido anterior
 * @param negocio el menú de hoy, de catalogo.obtenerNegocio()
 * @returns { carrito, faltantes, cambioPrecio } faltantes: nombres de lo que no se pudo agregar
 */
export function rearmarCarrito(productos, negocio) {
  const menu = new Map(negocio.secciones.flatMap((s) => s.productos).map((p) => [p.id, p]))
  let carrito = CARRITO_VACIO
  const faltantes = []
  let cambioPrecio = false
  for (const anterior of productos) {
    const producto = menu.get(anterior.productoId)
    const opciones = producto ? opcionesDeHoy(producto.grupos, anterior.opciones) : null
    if (opciones === null) {
      faltantes.push(anterior.nombre)
      continue
    }
    const clave = claveDe({ id: producto.id, opciones })
    carrito = cambiarNotas(cambiarCantidad(agregar(carrito, negocio, producto, opciones), clave, anterior.cantidad), clave, anterior.notas ?? '')
    cambioPrecio ||= carrito.productos.find((p) => claveDe(p) === clave).precioCentavos !== anterior.precioUnitarioCentavos
  }
  return { carrito, faltantes, cambioPrecio }
}

/** Lo que el cliente debe saber antes de confirmar, o null si todo quedó igual. */
export function avisoDeRearmado({ faltantes, cambioPrecio }, abierto) {
  const frases = []
  if (faltantes.length > 0) frases.push(`No se agregó: ${faltantes.join(', ')}. Ya no está o cambiaron sus opciones; búscalo en el menú.`)
  if (cambioPrecio) frases.push('Algún precio cambió desde entonces.')
  if (!abierto) frases.push('El negocio está cerrado: tu carrito se queda guardado para cuando abra.')
  return frases.length > 0 ? frases.join(' ') : null
}
