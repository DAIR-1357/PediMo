import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import test from 'node:test'
import Dexie from 'dexie'
import { crearAlmacen } from '../../src/repartidor/almacen.js'

const FECHA = '2026-12-06T18:00:00.000Z'
const CLAVE = 'QZ7K-CLAVE'
const pedido = (id, estado, extra) => ({
  id, estado, repartidorId: 2, claveBloqueada: false, clienteNombre: 'Cliente', restaurante: { nombre: 'Fonda' }, ...extra,
})

let consecutivo = 0
/** Almacén nuevo con los pedidos dados. Cada prueba usa su propia base. */
async function preparar(t, pedidos) {
  const nombre = `prueba-${++consecutivo}`
  const ref = { nombre, almacen: crearAlmacen(nombre) }
  t.after(() => ref.almacen.borrarTodo())
  await ref.almacen.reemplazarPedidos(2, pedidos, FECHA)
  return ref
}

/** Todo lo que hay escrito en IndexedDB, sin pasar por almacen.js. */
async function contenidoBruto(nombre) {
  const db = await new Dexie(nombre).open()
  const filas = await Promise.all(db.tables.map((tabla) => tabla.toArray()))
  db.close()
  return JSON.stringify(filas)
}

async function resolver(almacen, respuesta) {
  const [cambio] = await almacen.leerPendientes(2, 1)
  await almacen.guardarResultados([{ cambio, respuesta: { idCambio: cambio.idCambio, ...respuesta } }])
}

test('guarda los pedidos con la fecha de última sincronización y los sustituye en la siguiente', async (t) => {
  const { almacen } = await preparar(t, [pedido(1, 'ASIGNADO'), pedido(3, 'RECOGIDO')])
  let vista = await almacen.leerVista(2)
  assert.deepEqual(vista.pedidos.map((p) => p.id), [1, 3])
  assert.equal(vista.ultimaSincronizacion, FECHA)

  await almacen.reemplazarPedidos(2, [pedido(3, 'RECOGIDO')], '2026-12-06T19:00:00.000Z')
  vista = await almacen.leerVista(2)
  assert.deepEqual(vista.pedidos.map((p) => p.id), [3])
  assert.equal(vista.ultimaSincronizacion, '2026-12-06T19:00:00.000Z')
})

test('sin conexión: al reabrir la app se leen los pedidos, la fecha y la cola', async (t) => {
  const ref = await preparar(t, [pedido(1, 'ASIGNADO')])
  await ref.almacen.encolar(2, { pedidoId: 1, a: 'RECOGIDO' })
  ref.almacen.cerrar()
  const red = t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('sin señal') })

  ref.almacen = crearAlmacen(ref.nombre)
  const vista = await ref.almacen.leerVista(2)
  assert.equal(vista.pedidos[0].clienteNombre, 'Cliente')
  assert.equal(vista.pedidos[0].estado, 'RECOGIDO')
  assert.equal(vista.ultimaSincronizacion, FECHA)
  assert.equal(vista.cola.length, 1)
  assert.equal(red.mock.callCount(), 0)
  assert.equal((await ref.almacen.leerVista(1)).pedidos.length, 0)
})

test('encola en orden, con idCambio propio y la hora del teléfono', async (t) => {
  const { almacen } = await preparar(t, [pedido(1, 'ASIGNADO')])
  const primero = await almacen.encolar(2, { pedidoId: 1, a: 'RECOGIDO' }, new Date(FECHA))
  const segundo = await almacen.encolar(2, { pedidoId: 1, a: 'ENTREGADO', claveEntrega: CLAVE })
  const cola = await almacen.leerPendientes(2, 20)
  assert.notEqual(primero, segundo)
  assert.deepEqual(cola.map((c) => [c.idCambio, c.a]), [[primero, 'RECOGIDO'], [segundo, 'ENTREGADO']])
  assert.equal(cola[0].horaTelefono, FECHA)
  assert.equal(cola[1].claveEntrega, CLAVE)
})

test('dos toques simultáneos encolan un solo cambio; un pedido ajeno no se encola', async (t) => {
  const { almacen } = await preparar(t, [pedido(1, 'ASIGNADO')])
  const toques = await Promise.allSettled([1, 2].map(() => almacen.encolar(2, { pedidoId: 1, a: 'RECOGIDO' })))
  assert.deepEqual(toques.map((r) => r.status).sort(), ['fulfilled', 'rejected'])
  await assert.rejects(almacen.encolar(1, { pedidoId: 1, a: 'RECOGIDO' }), { name: 'ErrorCambio' })
  assert.equal((await almacen.leerPendientes(2, 20)).length, 1)
})

test('el cambio sale de la cola solo al resolverse', async (t) => {
  const { almacen } = await preparar(t, [pedido(1, 'ASIGNADO')])
  const idCambio = await almacen.encolar(2, { pedidoId: 1, a: 'RECOGIDO' })

  // Leerlo para enviarlo, refrescar pedidos, recibir un lote vacío o intentar descartarlo no lo quita.
  await almacen.leerPendientes(2, 20)
  await almacen.reemplazarPedidos(2, [pedido(1, 'ASIGNADO')], FECHA)
  await almacen.guardarResultados([])
  await assert.rejects(almacen.descartarError(2, idCambio, 'ya no'), /Solo se pueden descartar cambios con error/)
  assert.equal((await almacen.leerPendientes(2, 20)).length, 1)

  await resolver(almacen, { resultado: 'APLICADO', pedido: { id: 1, estado: 'RECOGIDO', repartidorId: 2 } })
  const vista = await almacen.leerVista(2)
  assert.equal(vista.cola.length, 0)
  assert.equal(vista.rechazos.length, 0)
  assert.equal(vista.pedidos[0].estado, 'RECOGIDO')
  assert.equal(vista.pedidos[0].porEnviar, false)
  assert.equal(vista.pedidos[0].restaurante.nombre, 'Fonda')
})

const RESPUESTAS = {
  APLICADO: { resultado: 'APLICADO', pedido: { id: 1, estado: 'ENTREGADO', repartidorId: 2 } },
  RECHAZADO: { resultado: 'RECHAZADO', razon: 'clave incorrecta', pedido: { id: 1, estado: 'RECOGIDO', repartidorId: 2, claveBloqueada: true } },
  ERROR: { resultado: 'ERROR', error: 'Pedido no encontrado' },
}
for (const [nombre, respuesta] of Object.entries(RESPUESTAS)) {
  test(`la clave de entrega se borra de IndexedDB al responder ${nombre}`, async (t) => {
    const ref = await preparar(t, [pedido(1, 'RECOGIDO')])
    await ref.almacen.encolar(2, { pedidoId: 1, a: 'ENTREGADO', claveEntrega: CLAVE })
    assert.ok((await contenidoBruto(ref.nombre)).includes(CLAVE)) // se necesita hasta que haya respuesta
    assert.equal(JSON.stringify(await ref.almacen.leerVista(2)).includes(CLAVE), false)

    await resolver(ref.almacen, respuesta)
    assert.doesNotMatch(await contenidoBruto(ref.nombre), /QZ7K-CLAVE|claveEntrega/)
    assert.equal((await ref.almacen.leerPendientes(2, 20)).length, 0)
  })
}

test('RECHAZADO guarda la razón hasta descartarla y actualiza el bloqueo de clave', async (t) => {
  const { almacen } = await preparar(t, [pedido(1, 'RECOGIDO')])
  const idCambio = await almacen.encolar(2, { pedidoId: 1, a: 'ENTREGADO', claveEntrega: CLAVE })
  await resolver(almacen, RESPUESTAS.RECHAZADO)
  const vista = await almacen.leerVista(2)
  assert.deepEqual(vista.rechazos.map((r) => [r.idCambio, r.razon]), [[idCambio, 'clave incorrecta']])
  assert.equal(vista.pedidos[0].claveBloqueada, true)
  await almacen.descartarRechazo(idCambio)
  assert.equal((await almacen.leerVista(2)).rechazos.length, 0)
})

test('ERROR queda visible hasta descartarlo con motivo, y el descarte se registra', async (t) => {
  const { almacen } = await preparar(t, [pedido(1, 'ASIGNADO')])
  const idCambio = await almacen.encolar(2, { pedidoId: 1, a: 'RECOGIDO' })
  await resolver(almacen, RESPUESTAS.ERROR)
  const { cola } = await almacen.leerVista(2)
  assert.deepEqual(cola.map((c) => [c.estado, c.razon]), [['ERROR', 'Pedido no encontrado']])

  // Sin motivo, o desde otro repartidor, no se descarta nada.
  for (const vacio of [undefined, '', '   ']) {
    await assert.rejects(almacen.descartarError(2, idCambio, vacio), { name: 'ErrorCambio', message: /Escribe el motivo/ })
  }
  await assert.rejects(almacen.descartarError(1, idCambio, 'x'), { name: 'ErrorCambio' })
  assert.equal((await almacen.leerVista(2)).cola.length, 1)
  assert.deepEqual(await almacen.leerDescartes(2), [])

  await almacen.descartarError(2, idCambio, ' El pedido se borró ', new Date(FECHA))
  assert.equal((await almacen.leerVista(2)).cola.length, 0)
  const [descarte] = await almacen.leerDescartes(2)
  assert.equal(descarte.idCambio, idCambio)
  assert.equal(descarte.motivo, 'El pedido se borró')
  assert.equal(descarte.errorServidor, 'Pedido no encontrado')
  assert.equal(descarte.descartadoEn, FECHA)
  assert.deepEqual(await almacen.leerDescartes(1), [])
})

test('si el pedido ya no es del repartidor, se borra del teléfono', async (t) => {
  const { almacen } = await preparar(t, [pedido(1, 'ASIGNADO')])
  await almacen.encolar(2, { pedidoId: 1, a: 'RECOGIDO' })
  await resolver(almacen, { resultado: 'RECHAZADO', razon: 'no asignado', pedido: { id: 1, estado: 'ASIGNADO' } })
  assert.equal((await almacen.leerVista(2)).pedidos.length, 0)
})

test('actualizar de la versión 1 a la 2 conserva cola, pedidos, rechazos y fecha', async (t) => {
  const nombre = 'prueba-migracion'
  // Esquema de la versión 1 copiado a mano: no debe cambiar aunque cambie almacen.js.
  const v1 = new Dexie(nombre)
  v1.version(1).stores({
    pedidos: 'id, repartidorId',
    cola: '++orden, &idCambio, pedidoId, repartidorId, [repartidorId+estado]',
    rechazos: 'idCambio, repartidorId',
    sincronizaciones: 'repartidorId',
  })
  const base = { repartidorId: 2, horaTelefono: FECHA }
  const cola = [
    { ...base, orden: 5, idCambio: 'a', pedidoId: 1, a: 'RECOGIDO', estado: 'PENDIENTE' },
    { ...base, orden: 6, idCambio: 'b', pedidoId: 1, a: 'ENTREGADO', claveEntrega: CLAVE, estado: 'PENDIENTE' },
    { ...base, orden: 7, idCambio: 'c', pedidoId: 9, a: 'RECOGIDO', estado: 'ERROR', razon: 'Pedido no encontrado' },
  ]
  await v1.pedidos.bulkAdd([pedido(1, 'ASIGNADO'), pedido(3, 'ASIGNADO')])
  await v1.cola.bulkAdd(cola)
  await v1.rechazos.add({ ...base, idCambio: 'r', pedidoId: 3, a: 'RECOGIDO', razon: 'x' })
  await v1.sincronizaciones.add({ repartidorId: 2, fecha: FECHA })
  assert.equal(v1.verno, 1)
  v1.close()

  const almacen = crearAlmacen(nombre)
  t.after(() => almacen.borrarTodo())
  // Los pendientes siguen completos, con su clave y en orden: todavía deben enviarse.
  assert.deepEqual(await almacen.leerPendientes(2, 20), cola.slice(0, 2))
  const vista = await almacen.leerVista(2)
  assert.deepEqual(vista.cola.map((c) => [c.idCambio, c.estado]), [['a', 'PENDIENTE'], ['b', 'PENDIENTE'], ['c', 'ERROR']])
  assert.deepEqual(vista.pedidos.map((p) => [p.id, p.estado]), [[1, 'ENTREGADO'], [3, 'ASIGNADO']])
  assert.equal(vista.rechazos.length, 1)
  assert.equal(vista.ultimaSincronizacion, FECHA)

  // Un cambio nuevo queda después de los que ya estaban.
  const nuevo = await almacen.encolar(2, { pedidoId: 3, a: 'RECOGIDO' })
  assert.deepEqual((await almacen.leerPendientes(2, 20)).map((c) => c.idCambio), ['a', 'b', nuevo])

  const abierta = await new Dexie(nombre).open()
  assert.equal(abierta.verno, 2)
  assert.ok(abierta.tables.some((tabla) => tabla.name === 'descartes'))
  abierta.close()
})
