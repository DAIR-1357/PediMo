// Inicio y cierre de sesión, sin navegador: lo que se pide al servidor y lo que queda guardado.

import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import test from 'node:test'
import { entrar, entrarAdmin, salir } from '../src/acceso.js'
import { leerToken } from '../src/admin/sesion.js'
import { crearAlmacen } from '../src/repartidor/almacen.js'
import { crearApi } from '../src/repartidor/api.js'
import { crearSincronizador } from '../src/repartidor/sincronizador.js'
import { borrarSesion, guardarSesion, leerSesion, leerUltimoId, vencerSesion } from '../src/sesion.js'

const TOKEN = 't'.repeat(43)
const OTRO_TOKEN = 'u'.repeat(43)

function almacenamiento(inicial = {}) {
  const m = new Map(Object.entries(inicial))
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }
}
const json = (cuerpo, status = 200) => new Response(JSON.stringify(cuerpo), { status })

test('entrar: con PIN correcto guarda el número y el token; el PIN no se guarda', async () => {
  for (const [rol, enApi, otroRol] of [['repartidor', 'REPARTIDOR', 'restaurante'], ['restaurante', 'RESTAURANTE', 'repartidor']]) {
    const a = almacenamiento()
    let llamada
    const fetch = async (url, opciones) => {
      llamada = { url, ...opciones }
      return json({ ok: true, token: TOKEN, expiraEn: '2027-01-05T00:00:00.000Z' })
    }
    assert.deepEqual(await entrar(rol, ' 2 ', ' 048213 ', { fetch, almacenamiento: a }), { id: 2, token: TOKEN })
    assert.deepEqual([llamada.method, llamada.url], ['POST', '/api/sesion'])
    assert.deepEqual(JSON.parse(llamada.body), { rol: enApi, id: 2, secreto: '048213' })
    assert.deepEqual(leerSesion(rol, a), { id: 2, token: TOKEN })
    assert.equal(leerUltimoId(rol, a), 2)
    assert.ok(![...a.m.values()].join().includes('048213'))
    assert.equal(leerSesion(otroRol, a), null) // cada rol tiene su propia sesión
  }
})

test('entrar: con PIN incorrecto o sin señal no guarda nada; valida antes de llamar', async () => {
  const a = almacenamiento()
  const con = (fetch) => ({ fetch, almacenamiento: a })
  await assert.rejects(
    entrar('repartidor', '2', '111111', con(async () => json({ ok: false, error: 'Los datos de acceso no son correctos' }, 401))),
    { tipo: 'PETICION', message: 'Los datos de acceso no son correctos' },
  )
  await assert.rejects(entrar('repartidor', '2', '1', con(async () => { throw new TypeError('x') })), { tipo: 'RED' })
  await assert.rejects(entrar('repartidor', '2', '1', con(async () => new Response('<html>portal</html>'))), { tipo: 'SERVIDOR' })
  await assert.rejects(entrar('repartidor', '2', '1', con(async () => json({ ok: true }))), { tipo: 'SERVIDOR' })
  const nunca = con(async () => assert.fail('no debe llamar al servidor'))
  for (const id of ['', '0', '-1', '1.5', 'abc']) await assert.rejects(entrar('repartidor', id, '048213', nunca), /Escribe tu número/)
  await assert.rejects(entrar('repartidor', '2', '  ', nunca), /Escribe tu PIN/)
  assert.equal(a.m.size, 0)
})

test('entrarAdmin: manda solo la contraseña, sin recortarla, y guarda solo el token', async () => {
  const a = almacenamiento()
  let llamada
  const fetch = async (url, opciones) => {
    llamada = { url, ...opciones }
    return json({ ok: true, token: TOKEN, expiraEn: 'x' })
  }
  assert.equal(await entrarAdmin(' una contraseña larga ', { fetch, almacenamiento: a }), TOKEN)
  assert.equal(llamada.url, '/api/sesion/admin')
  assert.deepEqual(JSON.parse(llamada.body), { secreto: ' una contraseña larga ' })
  assert.equal(leerToken(a), TOKEN)
  assert.deepEqual([...a.m.values()], [TOKEN])
  await assert.rejects(entrarAdmin('', { fetch, almacenamiento: a }), /Escribe la contraseña/)
})

test('salir: pide cerrar la sesión con su token y no falla sin señal', async () => {
  let llamada
  await salir(TOKEN, { fetch: async (url, opciones) => { llamada = { url, ...opciones }; return json({ ok: true }) } })
  assert.deepEqual([llamada.method, llamada.url, llamada.headers.Authorization], ['DELETE', '/api/sesion', `Bearer ${TOKEN}`])
  await salir(TOKEN, { fetch: async () => { throw new TypeError('Failed to fetch') } })
  await salir(null, { fetch: async () => assert.fail('sin token no hay nada que cerrar') })
})

test('sesión: al vencer conserva el número, y un 401 atrasado no cierra la sesión nueva', () => {
  const a = almacenamiento()
  guardarSesion('repartidor', { id: 2, token: OTRO_TOKEN }, a)
  vencerSesion('repartidor', TOKEN, a)
  assert.deepEqual(leerSesion('repartidor', a), { id: 2, token: OTRO_TOKEN })
  vencerSesion('repartidor', OTRO_TOKEN, a)
  assert.deepEqual(leerSesion('repartidor', a), { id: 2, token: null })
  for (const roto of ['', 'x', 'null', '{}', '{"id":0,"token":"a"}', '{"id":2}']) {
    assert.equal(leerSesion('repartidor', almacenamiento({ 'pedimo.repartidorSesion': roto })), null, roto)
  }
  // Un teléfono que usaba la versión anterior conserva su número.
  assert.equal(leerUltimoId('repartidor', almacenamiento({ 'pedimo.repartidorId': '9' })), 9)
})

test('sesión vencida: la cola y los pedidos siguen en Dexie y se envían al volver a entrar', async () => {
  const a = almacenamiento()
  guardarSesion('repartidor', { id: 2, token: TOKEN }, a)
  let vigente = null // el servidor ya no acepta ninguna sesión
  let avisos = 0
  const enviados = []
  const api = crearApi({
    almacenamiento: a,
    alPerderAcceso: () => { avisos += 1 },
    fetch: async (url, { headers, body }) => {
      if (headers.Authorization !== `Bearer ${vigente}`) return json({ ok: false, error: 'Tu sesión no es válida' }, 401)
      if (!url.endsWith('/sincronizar')) return json({ ok: true, pedidos: [], sincronizadoEn: '2026-12-06T20:00:00.000Z' })
      const { cambios } = JSON.parse(body)
      enviados.push(...cambios.map((c) => c.idCambio))
      return json({ ok: true, resultados: cambios.map((c) => ({ idCambio: c.idCambio, resultado: 'APLICADO' })) })
    },
  })
  const almacen = crearAlmacen('sesion-vencida')
  const s = crearSincronizador({ almacen, api, leerRepartidorId: () => 2 })
  await almacen.reemplazarPedidos(2, [{ id: 7, repartidorId: 2, estado: 'ASIGNADO' }], '2026-12-06T18:00:00.000Z')
  const recogido = await almacen.encolar(2, { pedidoId: 7, a: 'RECOGIDO' })

  await s.sincronizar()
  assert.equal(avisos, 1)
  assert.deepEqual(leerSesion('repartidor', a), { id: 2, token: null })
  let vista = await almacen.leerVista(2)
  assert.deepEqual(vista.pedidos.map((p) => p.id), [7])
  assert.deepEqual(vista.cola.map((c) => [c.idCambio, c.estado]), [[recogido, 'PENDIENTE']])

  // Sin sesión se puede seguir registrando; nada sale del teléfono.
  const entregado = await almacen.encolar(2, { pedidoId: 7, a: 'ENTREGADO', claveEntrega: '1234' })
  await s.sincronizar()
  assert.deepEqual(enviados, [])

  vigente = OTRO_TOKEN
  await entrar('repartidor', 2, '048213', { almacenamiento: a, fetch: async () => json({ ok: true, token: OTRO_TOKEN, expiraEn: 'x' }) })
  await s.sincronizar()
  assert.deepEqual(enviados, [recogido, entregado])
  vista = await almacen.leerVista(2)
  assert.equal(vista.cola.length, 0)
  await almacen.borrarTodo()
})

test('la cola de un repartidor nunca sale con la sesión de otro', async () => {
  const a = almacenamiento()
  guardarSesion('repartidor', { id: 3, token: TOKEN }, a)
  const api = crearApi({ almacenamiento: a, fetch: async () => assert.fail('no debe llamar al servidor') })
  await assert.rejects(api.enviarCambios(2, [{ idCambio: 'x' }]), { tipo: 'ACCESO' })
  assert.deepEqual(leerSesion('repartidor', a), { id: 3, token: TOKEN })
})

// --- Datos del teléfono al cerrar la sesión ---

const FECHA = '2026-12-06T18:00:00.000Z'
const pedidoDe = (repartidorId, id) => ({ id, repartidorId, estado: 'ASIGNADO', clienteDireccion: 'Calle 2' })

test('cerrar sesión con la cola vacía: borra los pedidos de ese repartidor y no los de otro', async () => {
  const almacen = crearAlmacen('salir-sin-cola')
  await almacen.reemplazarPedidos(2, [pedidoDe(2, 7), pedidoDe(2, 8)], FECHA)
  await almacen.reemplazarPedidos(3, [pedidoDe(3, 9)], FECHA)
  await almacen.encolar(3, { pedidoId: 9, a: 'RECOGIDO' }) // la cola de otro no cuenta
  assert.equal(await almacen.limpiarAlSalir(2), true)
  const vista = await almacen.leerVista(2)
  assert.deepEqual([vista.pedidos, vista.cola, vista.ultimaSincronizacion], [[], [], null])
  const ajena = await almacen.leerVista(3)
  assert.deepEqual([ajena.pedidos.length, ajena.cola.length], [1, 1])
  await almacen.borrarTodo()
})

test('cerrar sesión con cambios en la cola: conserva pedidos y cola hasta sincronizar', async () => {
  const almacen = crearAlmacen('salir-con-cola')
  await almacen.reemplazarPedidos(2, [pedidoDe(2, 7)], FECHA)
  await almacen.encolar(2, { pedidoId: 7, a: 'RECOGIDO' })
  const antes = await almacen.leerVista(2)
  assert.equal(await almacen.limpiarAlSalir(2), false)
  assert.deepEqual(await almacen.leerVista(2), antes)

  // Un cambio con ERROR también se conserva: su dueño todavía no lo ha visto o descartado.
  const [cambio] = await almacen.leerPendientes(2, 1)
  await almacen.guardarResultados([{ cambio, respuesta: { resultado: 'ERROR', error: 'x' } }])
  assert.equal(await almacen.limpiarAlSalir(2), false)

  await almacen.descartarError(2, cambio.idCambio, 'ya no aplica')
  assert.equal(await almacen.limpiarAlSalir(2), true)
  assert.deepEqual((await almacen.leerVista(2)).pedidos, [])
  await almacen.borrarTodo()
})

test('una descarga que llega después de cerrar la sesión no vuelve a guardar los pedidos', async () => {
  const a = almacenamiento()
  guardarSesion('repartidor', { id: 2, token: TOKEN }, a)
  const almacen = crearAlmacen('descarga-tardia')
  let responder
  const api = crearApi({ almacenamiento: a, fetch: () => new Promise((r) => { responder = r }) })
  const s = crearSincronizador({ almacen, api, leerRepartidorId: () => 2 })
  const enCurso = s.sincronizar()
  while (!responder) await new Promise((r) => setTimeout(r, 1))
  borrarSesion('repartidor', a)
  await almacen.limpiarAlSalir(2)
  responder(json({ ok: true, pedidos: [pedidoDe(2, 7)], sincronizadoEn: FECHA }))
  await enCurso
  assert.deepEqual((await almacen.leerVista(2)).pedidos, [])
  await almacen.borrarTodo()
})
