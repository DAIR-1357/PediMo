import assert from 'node:assert/strict'
import test from 'node:test'
import { guardarOrden, leerOrden, ordenarNegocios } from '../../src/cliente/orden.js'
import { avisoDeRearmado, rearmarCarrito } from '../../src/cliente/volverAPedir.js'
import { puedeAgregarseEnIphone } from '../../src/instalar.js'

const TAMANO = { id: 1, nombre: 'Tamaño', minimo: 1, maximo: 1, opciones: [{ id: 2, nombre: 'Grande', precioExtraCentavos: 4000 }, { id: 3, nombre: 'Chica', precioExtraCentavos: 0 }] }
const producto = (id, nombre, precioCentavos, grupos = []) => ({ id, nombre, precioCentavos, precioListaCentavos: null, grupos })
const negocio = (...productos) => ({ id: 5, nombre: 'Fonda', secciones: [{ nombre: 'Menú', productos }] })
const renglon = (productoId, nombre, datos = {}) => ({ productoId, nombre, cantidad: 2, precioUnitarioCentavos: 10000, notas: null, opciones: [], ...datos })
const GRANDE = { opcionId: 2, grupo: 'Tamaño', nombre: 'Grande', precioExtraCentavos: 3000 }

test('volver a pedir: conserva cantidad, notas y opciones, con los precios de hoy', () => {
  const r = rearmarCarrito(
    [renglon(1, 'Taco', { notas: 'Sin cebolla' }), renglon(2, 'Pizza', { cantidad: 1, precioUnitarioCentavos: 13000, opciones: [GRANDE] })],
    negocio(producto(1, 'Taco', 10000), producto(2, 'Pizza', 10000, [TAMANO])),
  )
  assert.deepEqual(r.carrito.negocio, { id: 5, nombre: 'Fonda' })
  assert.deepEqual(r.carrito.productos.map((p) => [p.id, p.cantidad, p.precioCentavos, p.notas, p.opciones.map((o) => o.id)]), [
    [1, 2, 10000, 'Sin cebolla', []],
    [2, 1, 14000, '', [2]],
  ])
  assert.deepEqual([r.faltantes, r.cambioPrecio], [[], true])
})

test('volver a pedir: lo que ya no está, o pide otra elección, queda fuera y se avisa', () => {
  const menu = negocio(producto(1, 'Taco', 10000), producto(2, 'Pizza', 10000, [TAMANO]))
  const r = rearmarCarrito(
    [renglon(1, 'Taco'), renglon(9, 'Agua'), renglon(2, 'Pizza'), renglon(1, 'Taco con queso', { opciones: [{ ...GRANDE, opcionId: 77 }] })],
    menu,
  )
  assert.deepEqual(r.faltantes, ['Agua', 'Pizza', 'Taco con queso'])
  assert.deepEqual(r.carrito.productos.map((p) => p.id), [1])
  assert.match(avisoDeRearmado(r, false), /No se agregó: Agua, Pizza, Taco con queso\..*está cerrado/)
  assert.equal(avisoDeRearmado({ faltantes: [], cambioPrecio: false }, true), null)
  assert.equal(rearmarCarrito([renglon(9, 'Agua')], menu).carrito.negocio, null)
})

test('ordenar: los abiertos siempre primero y los empates por nombre', () => {
  const n = (nombre, abierto, tiempoMin) => ({ nombre, abierto, tiempoMin })
  const lista = [n('Beto', true, 40), n('Ana', false, 10), n('Zoe', true, 20), n('Ema', true, 20)]
  const nombres = (orden) => ordenarNegocios(lista, orden).map((x) => x.nombre)
  assert.deepEqual(nombres('RAPIDOS'), ['Ema', 'Zoe', 'Beto', 'Ana'])
  assert.deepEqual(nombres('NOMBRE'), ['Beto', 'Ema', 'Zoe', 'Ana'])
  const conEstrellas = [{ ...lista[0], calificacion: { promedio: 4.2, cantidad: 9 } }, { ...lista[2], calificacion: { promedio: 4.8, cantidad: 5 } }, lista[3]]
  assert.deepEqual(ordenarNegocios(conEstrellas, 'CALIFICADOS').map((x) => x.nombre), ['Zoe', 'Beto', 'Ema'])
  const m = new Map()
  const a = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }
  assert.equal(leerOrden(a), 'NOMBRE')
  guardarOrden('RAPIDOS', a)
  assert.equal(leerOrden(a), 'RAPIDOS')
  guardarOrden('OTRO', a)
  assert.equal(leerOrden(a), 'NOMBRE')
})

test('guía de iPhone: solo en iPhone y iPad, y no si ya está instalada', () => {
  const en = (userAgent, { instalada = false, ...mas } = {}) => puedeAgregarseEnIphone({ navigator: { userAgent, ...mas }, matchMedia: () => ({ matches: instalada }) })
  assert.equal(en('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), true)
  assert.equal(en('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', { maxTouchPoints: 5 }), true)
  assert.equal(en('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', { maxTouchPoints: 0 }), false)
  assert.equal(en('Mozilla/5.0 (Linux; Android 15)'), false)
  assert.equal(en('iPhone', { instalada: true }), false)
  assert.equal(en('iPhone', { standalone: true }), false)
})
