import assert from 'node:assert/strict'
import test from 'node:test'
import { crearApi } from '../../src/repartidor/api.js'
import { guardarSesion, leerSesion } from '../../src/sesion.js'

function almacenamiento() {
  const m = new Map()
  const a = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }
  guardarSesion('repartidor', { id: 2, token: 'secreto' }, a)
  return a
}

const json = (cuerpo, status = 200) => async () => new Response(JSON.stringify(cuerpo), { status })

test('api: manda la sesión en Authorization y el lote en el cuerpo', async () => {
  let llamada
  const api = crearApi({
    almacenamiento: almacenamiento(),
    fetch: async (url, opciones) => {
      llamada = { url, ...opciones }
      return new Response(JSON.stringify({ ok: true, resultados: [] }))
    },
  })
  await api.enviarCambios(2, [{ idCambio: 'x' }])
  assert.equal(llamada.url, '/api/repartidor/sincronizar')
  assert.equal(llamada.method, 'POST')
  assert.deepEqual(llamada.headers, { Authorization: 'Bearer secreto', 'Content-Type': 'application/json' })
  assert.deepEqual(JSON.parse(llamada.body), { cambios: [{ idCambio: 'x' }] })
})

test('api: clasifica los fallos', async () => {
  const casos = [
    [async () => { throw new TypeError('Failed to fetch') }, 'RED'],
    [json({ ok: false, error: 'Error interno' }, 500), 'SERVIDOR'],
    [json({ ok: false }, 429), 'SERVIDOR'],
    [async () => new Response('<html>portal</html>'), 'SERVIDOR'],
    [json({ ok: true }), 'SERVIDOR'],
    [json({ ok: false, error: 'Repartidor suspendido' }, 403), 'PETICION'],
    [async () => new Response('<html>proxy</html>', { status: 401 }), 'SERVIDOR'],
    [json({ ok: false, error: 'Tu sesión venció' }, 401), 'ACCESO'],
  ]
  for (const [fetch, tipo] of casos) {
    const a = almacenamiento()
    await assert.rejects(crearApi({ fetch, almacenamiento: a }).obtenerPedidos(2), { name: 'ErrorApi', tipo })
    // Solo un 401 de la API vence la sesión.
    assert.equal(leerSesion('repartidor', a).token, tipo === 'ACCESO' ? null : 'secreto')
  }
  await assert.rejects(crearApi({ fetch: casos[5][0], almacenamiento: almacenamiento() }).obtenerPedidos(2), { message: 'Repartidor suspendido' })
})

test('api: consulta y cambia la disponibilidad; rechaza una respuesta incompleta', async () => {
  const llamadas = []
  const hasta = '2026-12-08T05:00:00.000Z'
  const api = crearApi({
    almacenamiento: almacenamiento(),
    fetch: async (url, { method, body }) => {
      llamadas.push([method, url, body])
      return new Response(JSON.stringify({ ok: true, disponibleHasta: body === '{"disponible":false}' ? null : hasta }))
    },
  })
  assert.deepEqual(await api.obtenerDisponibilidad(2), { disponibleHasta: hasta, aceptaAutomatico: false, documentosVencidos: null, selfie: null, selfieRechazada: false })
  assert.deepEqual(await api.cambiarDisponibilidad(2, true), { disponibleHasta: hasta, aceptaAutomatico: false, documentosVencidos: null, selfie: null, selfieRechazada: false })
  assert.deepEqual(await api.cambiarDisponibilidad(2, false), { disponibleHasta: null, aceptaAutomatico: false, documentosVencidos: null, selfie: null, selfieRechazada: false })
  assert.deepEqual(llamadas, [
    ['GET', '/api/repartidor/disponibilidad', undefined],
    ['POST', '/api/repartidor/disponibilidad', '{"disponible":true}'],
    ['POST', '/api/repartidor/disponibilidad', '{"disponible":false}'],
  ])
  const incompleta = crearApi({ fetch: json({ ok: true }), almacenamiento: almacenamiento() })
  await assert.rejects(incompleta.obtenerDisponibilidad(2), { tipo: 'SERVIDOR' })
})
