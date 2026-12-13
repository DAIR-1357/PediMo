import assert from 'node:assert/strict'
import test from 'node:test'
import { crearApiCatalogo, crearApiCliente } from '../../src/cliente/api.js'
import {
  agregar, ahorroCentavos, cambiarCantidad, cambiarNotas, cantidadDe, CARRITO_VACIO, claveDe, contarProductos, esDeOtroNegocio, guardarCarrito, leerCarrito,
  MAX_CANTIDAD, paraServidor, subtotalCentavos,
} from '../../src/cliente/carrito.js'
import { guardarPago, leerPago } from '../../src/cliente/pago.js'
import { leerPropina, OTRA, SIN_PROPINA } from '../../src/cliente/propina.js'
import { guardarSesion, leerSesion } from '../../src/sesion.js'

const FONDA = { id: 1, nombre: 'Fonda' }
const TACO = { id: 10, nombre: 'Taco', precioCentavos: 12550, descripcion: 'x', imagen: null }
const AGUA = { id: 11, nombre: 'Agua', precioCentavos: 4900 }

function almacenamiento() {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }
}

test('carrito: suma, cuenta y quita; los montos son enteros en centavos', () => {
  let c = agregar(agregar(agregar(CARRITO_VACIO, FONDA, TACO), FONDA, TACO), FONDA, AGUA)
  assert.equal(subtotalCentavos(c), 30000) // 2 × $125.50 + $49, el ejemplo del documento
  assert.equal(contarProductos(c), 3)
  assert.equal(cantidadDe(c, 10), 2)
  c = cambiarCantidad(c, '10', 0)
  assert.deepEqual(c.productos.map((p) => p.id), [11])
  assert.equal(cambiarCantidad(c, '11', 500).productos[0].cantidad, MAX_CANTIDAD)
  assert.equal(cambiarCantidad(c, '11', 0), CARRITO_VACIO)
})

test('carrito: agregar de otro negocio empieza de nuevo', () => {
  const c = agregar(CARRITO_VACIO, FONDA, TACO)
  assert.equal(esDeOtroNegocio(CARRITO_VACIO, 2), false)
  assert.equal(esDeOtroNegocio(c, 1), false)
  assert.equal(esDeOtroNegocio(c, 2), true)
  const otro = agregar(c, { id: 2, nombre: 'Tienda' }, AGUA)
  assert.equal(otro.negocio.id, 2)
  assert.deepEqual(otro.productos.map((p) => p.id), [11])
})

test('paraServidor: sin precios ni nombres, y las notas solo si hay', () => {
  const c = cambiarNotas(agregar(agregar(CARRITO_VACIO, FONDA, TACO), FONDA, AGUA), '10', ' Sin cebolla ')
  assert.deepEqual(paraServidor(c), [{ productoId: 10, cantidad: 1, notas: 'Sin cebolla' }, { productoId: 11, cantidad: 1 }])
})

test('carrito guardado: se recupera; dañado o vacío no rompe la pantalla', () => {
  const a = almacenamiento()
  const c = agregar(CARRITO_VACIO, FONDA, TACO)
  guardarCarrito(c, a)
  assert.deepEqual(leerCarrito(a), c)
  const producto = c.productos[0]
  for (const malo of ['', '{', 'null', '{"negocio":null,"productos":[]}', JSON.stringify({ negocio: FONDA, productos: [{ ...producto, precioCentavos: 1.5 }] }), JSON.stringify({ negocio: FONDA, productos: [null] })]) {
    a.setItem('pedimo.carrito', malo)
    assert.equal(leerCarrito(a), CARRITO_VACIO, malo)
  }
})

test('pago: recuerda la dirección del pedido y descarta lo que no es un enlace web', () => {
  const a = almacenamiento()
  assert.equal(leerPago(a), null)
  guardarPago({ pedidoId: 7, url: 'https://pago.example/1' }, a)
  assert.deepEqual(leerPago(a), { pedidoId: 7, url: 'https://pago.example/1' })
  guardarPago({ pedidoId: 7, url: 'javascript:alert(1)' }, a)
  assert.equal(leerPago(a), null)
})

const respuesta = (cuerpo, status = 200) => async () => new Response(JSON.stringify(cuerpo), { status })

test('catálogo: no manda sesión y escapa la búsqueda', async () => {
  let llamada
  const api = crearApiCatalogo({
    fetch: async (url, opciones) => {
      llamada = { url, ...opciones }
      return new Response(JSON.stringify({ ok: true, negocios: [], productos: [] }))
    },
  })
  await api.buscar('café & pan')
  assert.equal(llamada.url, '/api/catalogo/buscar?q=caf%C3%A9%20%26%20pan')
  assert.deepEqual(llamada.headers, {})
})

test('api del cliente: un rechazo, un 503 con motivo y una falla del servidor se distinguen', async () => {
  const a = almacenamiento()
  guardarSesion('cliente', { id: 5, token: 'secreto' }, a)
  const con = (fetch) => crearApiCliente(5, { fetch, almacenamiento: a })
  await assert.rejects(con(respuesta({ ok: false, error: 'Fuera de zona' }, 422)).cotizar({}), { tipo: 'PETICION', message: 'Fuera de zona' })
  await assert.rejects(con(respuesta({ ok: false, error: 'Sin pago' }, 503)).crearPedido({}), { tipo: 'PETICION', message: 'Sin pago' })
  await assert.rejects(con(respuesta({ ok: false, error: 'x' }, 500)).crearPedido({}), { tipo: 'SERVIDOR' })
  await assert.rejects(con(async () => { throw new TypeError('red') }).crearPedido({}), { tipo: 'RED' })
  assert.deepEqual(await con(respuesta({ ok: true, repetido: true, pedido: { id: 9 } })).crearPedido({}), { pedido: { id: 9 }, urlPago: null })
  assert.equal(await con(respuesta({ ok: true, urlPago: 'https://pago.example/1' })).abrirPago(9), 'https://pago.example/1')
})

test('api del cliente: un 401 vence la sesión y avisa; nunca usa la de otro', async () => {
  const a = almacenamiento()
  guardarSesion('cliente', { id: 5, token: 'secreto' }, a)
  let avisos = 0
  const opciones = { fetch: respuesta({ ok: false, error: 'x' }, 401), almacenamiento: a, alPerderAcceso: () => { avisos += 1 } }
  await assert.rejects(crearApiCliente(6, opciones).obtenerPerfil(), { tipo: 'ACCESO' })
  assert.equal(leerSesion('cliente', a).token, 'secreto')
  await assert.rejects(crearApiCliente(5, opciones).obtenerPerfil(), { tipo: 'ACCESO' })
  assert.deepEqual(leerSesion('cliente', a), { id: 5, token: null })
  assert.equal(avisos, 2)
})

test('propina: nada por defecto, centavos exactos y tope', () => {
  assert.deepEqual(leerPropina(SIN_PROPINA, 20000), { centavos: 0 })
  assert.deepEqual(leerPropina({ opcion: 1000, texto: '99' }, 20000), { centavos: 1000 })
  assert.deepEqual(leerPropina({ opcion: OTRA, texto: '15.50' }, 20000), { centavos: 1550 })
  assert.match(leerPropina({ opcion: OTRA, texto: '200.01' }, 20000).error, /hasta \$200\.00/)
  for (const texto of ['', 'x', '-5']) assert.ok(leerPropina({ opcion: OTRA, texto }, 20000).error)
})

test('carrito: con promoción suma lo rebajado y dice cuánto se ahorra; uno guardado antes sigue sirviendo', () => {
  const c = cambiarCantidad(agregar(agregar(CARRITO_VACIO, FONDA, { ...TACO, precioCentavos: 10040, precioListaCentavos: 12550 }), FONDA, AGUA), '10', 2)
  assert.equal(subtotalCentavos(c), 24980)
  assert.equal(ahorroCentavos(c), 5020)
  const a = almacenamiento()
  guardarCarrito(c, a)
  assert.deepEqual(leerCarrito(a), c)
  const anterior = { negocio: FONDA, productos: [{ id: 10, nombre: 'Taco', precioCentavos: 12550, cantidad: 1, notas: '' }] }
  guardarCarrito(anterior, a)
  assert.equal(ahorroCentavos(leerCarrito(a)), 0)
  assert.equal(contarProductos(leerCarrito(a)), 1)
})

const QUESO = { id: 3, grupo: 'Extras', nombre: 'Queso', precioExtraCentavos: 1000 }
const GRANDE = { id: 2, grupo: 'Tamaño', nombre: 'Grande', precioExtraCentavos: 4000 }

test('carrito: otras opciones van en otro renglón y las mismas suman, en cualquier orden', () => {
  const taco = { ...TACO, precioCentavos: 8000, precioListaCentavos: 10000 }
  let c = agregar(agregar(agregar(CARRITO_VACIO, FONDA, taco, [GRANDE, QUESO]), FONDA, taco, [QUESO, GRANDE]), FONDA, taco)
  assert.deepEqual(
    c.productos.map((p) => [claveDe(p), p.cantidad, p.precioCentavos, p.precioListaCentavos]),
    [['10-2-3', 2, 13000, 15000], ['10', 1, 8000, 10000]],
  )
  assert.equal(cantidadDe(c, 10), 3)
  assert.equal(ahorroCentavos(c), 6000)
  c = cambiarNotas(c, '10-2-3', 'Bien cocido')
  assert.deepEqual(paraServidor(c), [{ productoId: 10, cantidad: 2, notas: 'Bien cocido', opciones: [2, 3] }, { productoId: 10, cantidad: 1 }])
  const a = almacenamiento()
  guardarCarrito(c, a)
  assert.deepEqual(leerCarrito(a), c)
  guardarCarrito({ ...c, productos: [{ ...c.productos[0], opciones: [{ id: 2 }] }] }, a)
  assert.equal(leerCarrito(a), CARRITO_VACIO)
})
