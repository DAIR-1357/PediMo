import assert from 'node:assert/strict'
import test from 'node:test'
import { leerRuta, leerRutaRestaurante, resolverRuta } from '../src/rutas.js'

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

test('leerRutaRestaurante: pantallas, detalle y rutas que no son del restaurante', () => {
  for (const pantalla of ['pedidos', 'nuevo', 'ventas', 'reclamos', 'configuracion']) {
    assert.deepEqual(leerRutaRestaurante(`#/restaurante/${pantalla}`), { pantalla })
  }
  assert.deepEqual(leerRutaRestaurante('#/restaurante/pedidos/7'), { pantalla: 'detalle', pedidoId: 7 })
  for (const hash of ['#/restaurante', '#/restaurante/', '#/restaurante/otra', '#/restaurante/pedidos/0', '#/restaurante/nuevo/1']) {
    assert.deepEqual(leerRutaRestaurante(hash), { pantalla: 'pedidos' }, hash)
  }
  for (const hash of ['', '#/pedidos', '#/pedidos/7', '#/restaurantes', '#/cierre']) assert.equal(leerRutaRestaurante(hash), null, hash)
})
