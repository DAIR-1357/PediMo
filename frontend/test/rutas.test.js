import assert from 'node:assert/strict'
import test from 'node:test'
import { elegirRol, esRutaVacia, INICIO_POR_ROL, leerRuta, leerRutaAdmin, leerRutaCliente, leerRutaPublica, leerRutaRestaurante, rolDeRuta } from '../src/rutas.js'

test('leerRuta: cada pantalla y el detalle de un pedido', () => {
  for (const pantalla of ['pedidos', 'disponibles', 'cierre', 'perfil', 'soporte']) {
    assert.deepEqual(leerRuta(`#/${pantalla}`), { pantalla })
  }
  assert.deepEqual(leerRuta('#/pedidos/7'), { pantalla: 'detalle', pedidoId: 7 })
  assert.deepEqual(leerRuta('#/soporte/7'), { pantalla: 'soporte', pedidoId: 7 })
})

test('leerRuta: lo vacío, desconocido o mal formado lleva a pedidos', () => {
  for (const hash of ['', '#', '#/', '#/otra', '#/detalle', '#/pedidos/0', '#/pedidos/abc', '#/pedidos/1/2', '#/soporte/0', 'pedidos/7', '#/constructor']) {
    assert.deepEqual(leerRuta(hash), { pantalla: 'pedidos' }, hash)
  }
})

test('leerRutaRestaurante: pantallas, detalle y rutas que no son del restaurante', () => {
  for (const pantalla of ['pedidos', 'nuevo', 'menu', 'promociones', 'tienda', 'ventas', 'reclamos', 'perfil', 'soporte']) {
    assert.deepEqual(leerRutaRestaurante(`#/restaurante/${pantalla}`), { pantalla })
  }
  assert.deepEqual(leerRutaRestaurante('#/restaurante/pedidos/7'), { pantalla: 'detalle', pedidoId: 7 })
  assert.deepEqual(leerRutaRestaurante('#/restaurante/soporte/7'), { pantalla: 'soporte', pedidoId: 7 })
  for (const hash of ['#/restaurante', '#/restaurante/', '#/restaurante/otra', '#/restaurante/pedidos/0', '#/restaurante/nuevo/1']) {
    assert.deepEqual(leerRutaRestaurante(hash), { pantalla: 'pedidos' }, hash)
  }
  for (const hash of ['', '#/pedidos', '#/pedidos/7', '#/restaurantes', '#/cierre']) assert.equal(leerRutaRestaurante(hash), null, hash)
})

test('leerRutaPublica: registro y enlace de acceso; lo demás no es público', () => {
  assert.deepEqual(leerRutaPublica('#/registro'), { pantalla: 'registro' })
  assert.deepEqual(leerRutaPublica('#/activar/Ab-_9'), { pantalla: 'activar', token: 'Ab-_9' })
  assert.deepEqual(leerRutaPublica('#/pedido/Ab-_9'), { pantalla: 'pedido', token: 'Ab-_9' })
  for (const hash of ['', '#/', '#/pedido', '#/pedido/', '#/pedidos/7', '#/activar', '#/activar/', '#/activar/a/b', '#/pedidos', '#/admin/solicitudes', '#/solicitud']) assert.equal(leerRutaPublica(hash), null, hash)
})

test('leerRutaCliente: pantallas, detalles, enlaces que arma el servidor y rutas que no son del cliente', () => {
  for (const pantalla of ['inicio', 'carrito', 'entrar', 'registro', 'confirmar', 'pedidos', 'direcciones', 'perfil']) {
    assert.deepEqual(leerRutaCliente(`#/c/${pantalla}`), { pantalla })
  }
  assert.deepEqual(leerRutaCliente('#/c/negocio/7'), { pantalla: 'negocio', id: 7 })
  assert.deepEqual(leerRutaCliente('#/c/pedido/12'), { pantalla: 'pedido', id: 12 })
  const pago = 'sim-2f1c6a1e-0000-4000-8000-000000000000'
  assert.deepEqual(leerRutaCliente(`#/c/pago-simulado/${pago}`), { pantalla: 'pago-simulado', id: pago })
  for (const hash of ['#/c', '#/c/', '#/c/otra', '#/c/negocio/0', '#/c/pedido/abc', '#/c/pago-simulado/', '#/c/constructor']) {
    assert.deepEqual(leerRutaCliente(hash), { pantalla: 'inicio' }, hash)
  }
  for (const hash of ['', '#/', '#/cierre', '#/pedidos', '#/entrar', '#/pedido/Ab-_9']) assert.equal(leerRutaCliente(hash), null, hash)
})

test('esRutaVacia: solo al abrir sin ruta', () => {
  for (const hash of ['', '#', '#/']) assert.equal(esRutaVacia(hash), true, hash)
  for (const hash of ['#/entrar', '#/pedidos', '#/c/inicio']) assert.equal(esRutaVacia(hash), false, hash)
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
    ['', ['solicitante'], 'solicitante'],
    ['#/solicitud', ['repartidor'], 'repartidor'], // el enlace del rechazo, cuando ya se aprobó
    ['#/solicitud', [], null],
  ]
  for (const [hash, conSesion, esperado] of casos) assert.equal(elegirRol(hash, conSesion), esperado, `${hash} con ${conSesion}`)
})

test('leerRutaAdmin: pantallas, detalles y rutas que no son del administrador', () => {
  for (const pantalla of ['pedidos', 'restaurantes', 'repartidores', 'clientes', 'tarifas', 'reglas', 'cupones', 'cortes', 'reclamos', 'soporte', 'reportes']) {
    assert.deepEqual(leerRutaAdmin(`#/admin/${pantalla}`), { pantalla })
  }
  assert.deepEqual(leerRutaAdmin('#/admin/restaurantes/7'), { pantalla: 'restaurantes', id: 7 })
  assert.deepEqual(leerRutaAdmin('#/admin/repartidores/12'), { pantalla: 'repartidores', id: 12 })
  for (const hash of ['#/admin', '#/admin/', '#/admin/otra', '#/admin/restaurantes/0', '#/admin/tarifas/1', '#/admin/constructor']) {
    assert.deepEqual(leerRutaAdmin(hash), { pantalla: 'pedidos' }, hash)
  }
  for (const hash of ['', '#/pedidos', '#/administrador', '#/restaurante/pedidos']) assert.equal(leerRutaAdmin(hash), null, hash)
})

test('eliminar la cuenta tiene página pública, sin sesión', () => {
  assert.deepEqual(leerRutaPublica('#/eliminar-cuenta'), { pantalla: 'eliminar-cuenta' })
  assert.deepEqual(leerRutaPublica('#/cuenta-eliminada'), { pantalla: 'cuenta-eliminada' })
})
