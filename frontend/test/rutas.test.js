import assert from 'node:assert/strict'
import test from 'node:test'
import { elegirRol, INICIO_POR_ROL, leerRuta, leerRutaAdmin, leerRutaPublica, leerRutaRestaurante, rolDeRuta } from '../src/rutas.js'

test('leerRuta: cada pantalla y el detalle de un pedido', () => {
  for (const pantalla of ['pedidos', 'disponibles', 'cierre', 'perfil']) {
    assert.deepEqual(leerRuta(`#/${pantalla}`), { pantalla })
  }
  assert.deepEqual(leerRuta('#/pedidos/7'), { pantalla: 'detalle', pedidoId: 7 })
})

test('leerRuta: lo vacío, desconocido o mal formado lleva a pedidos', () => {
  for (const hash of ['', '#', '#/', '#/otra', '#/detalle', '#/pedidos/0', '#/pedidos/abc', '#/pedidos/1/2', '#/constructor']) {
    assert.deepEqual(leerRuta(hash), { pantalla: 'pedidos' }, hash)
  }
})

test('leerRutaRestaurante: pantallas, detalle y rutas que no son del restaurante', () => {
  for (const pantalla of ['pedidos', 'nuevo', 'menu', 'ventas', 'reclamos', 'perfil']) {
    assert.deepEqual(leerRutaRestaurante(`#/restaurante/${pantalla}`), { pantalla })
  }
  assert.deepEqual(leerRutaRestaurante('#/restaurante/pedidos/7'), { pantalla: 'detalle', pedidoId: 7 })
  for (const hash of ['#/restaurante', '#/restaurante/', '#/restaurante/otra', '#/restaurante/pedidos/0', '#/restaurante/nuevo/1']) {
    assert.deepEqual(leerRutaRestaurante(hash), { pantalla: 'pedidos' }, hash)
  }
  for (const hash of ['', '#/pedidos', '#/pedidos/7', '#/restaurantes', '#/cierre']) assert.equal(leerRutaRestaurante(hash), null, hash)
})

test('leerRutaPublica: solicitud y enlace de acceso; lo demás no es público', () => {
  assert.deepEqual(leerRutaPublica('#/solicitud'), { pantalla: 'solicitud' })
  assert.deepEqual(leerRutaPublica('#/activar/Ab-_9'), { pantalla: 'activar', token: 'Ab-_9' })
  assert.deepEqual(leerRutaPublica('#/pedido/Ab-_9'), { pantalla: 'pedido', token: 'Ab-_9' })
  for (const hash of ['', '#/', '#/pedido', '#/pedido/', '#/pedidos/7', '#/activar', '#/activar/', '#/activar/a/b', '#/pedidos', '#/admin/solicitudes']) assert.equal(leerRutaPublica(hash), null, hash)
})

test('rolDeRuta: el inicio de cada rol es de ese rol, y lo desconocido es del repartidor', () => {
  for (const [rol, inicio] of Object.entries(INICIO_POR_ROL)) assert.equal(rolDeRuta(inicio), rol)
  for (const hash of ['', '#/', '#/otra', '#/administrador', '#/restaurantes']) assert.equal(rolDeRuta(hash), 'repartidor', hash)
})

test('elegirRol: el de la ruta si tiene sesión; si no, el que la tenga; sin ninguna hay que entrar', () => {
  const casos = [
    ['', [], null],
    ['#/admin/tarifas', [], null],
    ['', ['restaurante'], 'restaurante'], // al abrir la app
    ['', ['repartidor'], 'repartidor'],
    ['', ['administrador'], 'administrador'],
    ['#/pedidos/7', ['restaurante'], 'restaurante'],
    ['#/admin/tarifas', ['repartidor'], 'repartidor'],
    ['#/restaurante/ventas', ['administrador'], 'administrador'],
    ['#/restaurante/ventas', ['administrador', 'restaurante'], 'restaurante'],
    ['#/pedidos', ['administrador', 'repartidor'], 'repartidor'],
  ]
  for (const [hash, conSesion, esperado] of casos) assert.equal(elegirRol(hash, conSesion), esperado, `${hash} con ${conSesion}`)
})

test('leerRutaAdmin: pantallas, detalles y rutas que no son del administrador', () => {
  for (const pantalla of ['pedidos', 'restaurantes', 'repartidores', 'tarifas', 'cortes', 'reclamos', 'reportes']) {
    assert.deepEqual(leerRutaAdmin(`#/admin/${pantalla}`), { pantalla })
  }
  assert.deepEqual(leerRutaAdmin('#/admin/restaurantes/7'), { pantalla: 'restaurantes', id: 7 })
  assert.deepEqual(leerRutaAdmin('#/admin/repartidores/12'), { pantalla: 'repartidores', id: 12 })
  for (const hash of ['#/admin', '#/admin/', '#/admin/otra', '#/admin/restaurantes/0', '#/admin/tarifas/1', '#/admin/constructor']) {
    assert.deepEqual(leerRutaAdmin(hash), { pantalla: 'pedidos' }, hash)
  }
  for (const hash of ['', '#/pedidos', '#/administrador', '#/restaurante/pedidos']) assert.equal(leerRutaAdmin(hash), null, hash)
})
