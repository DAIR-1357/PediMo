import assert from 'node:assert/strict'
import test from 'node:test'
import { leerRuta, resolverRuta } from '../src/rutas.js'

test('leerRuta: cada pantalla y el detalle de un pedido', () => {
  for (const pantalla of ['pedidos', 'disponibles', 'cierre', 'configuracion']) {
    assert.deepEqual(leerRuta(`#/${pantalla}`), { pantalla })
  }
  assert.deepEqual(leerRuta('#/pedidos/7'), { pantalla: 'detalle', pedidoId: 7 })
})

test('leerRuta: lo vacío, desconocido o mal formado lleva a pedidos', () => {
  for (const hash of ['', '#', '#/', '#/otra', '#/detalle', '#/pedidos/0', '#/pedidos/abc', '#/pedidos/1/2', '#/constructor']) {
    assert.deepEqual(leerRuta(hash), { pantalla: 'pedidos' }, hash)
  }
})

test('resolverRuta: sin repartidor configurado siempre lleva a configuración', () => {
  assert.deepEqual(resolverRuta('#/pedidos/7', null), { pantalla: 'configuracion' })
  assert.deepEqual(resolverRuta('#/pedidos/7', 2), { pantalla: 'detalle', pedidoId: 7 })
})
