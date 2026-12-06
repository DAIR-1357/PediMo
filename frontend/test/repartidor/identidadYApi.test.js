import assert from 'node:assert/strict'
import test from 'node:test'
import { crearApi } from '../../src/repartidor/api.js'
import { guardarRepartidorId, leerRepartidorId } from '../../src/repartidor/identidad.js'

function almacenamiento() {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }
}

const json = (cuerpo, status = 200) => async () => new Response(JSON.stringify(cuerpo), { status })

test('identidad: guarda y lee el id; rechaza valores inválidos', () => {
  const a = almacenamiento()
  assert.equal(leerRepartidorId(a), null)
  assert.equal(guardarRepartidorId(' 2 ', a), 2)
  assert.equal(leerRepartidorId(a), 2)
  for (const malo of ['', '0', '-1', '1.5', 'abc', null]) assert.throws(() => guardarRepartidorId(malo, a), TypeError)
  assert.equal(leerRepartidorId(a), 2)
})

test('api: manda el encabezado de identidad y el lote en el cuerpo', async () => {
  let llamada
  const api = crearApi({
    fetch: async (url, opciones) => {
      llamada = { url, ...opciones }
      return new Response(JSON.stringify({ ok: true, resultados: [] }))
    },
  })
  await api.enviarCambios(2, [{ idCambio: 'x' }])
  assert.equal(llamada.url, '/api/repartidor/sincronizar')
  assert.equal(llamada.method, 'POST')
  assert.equal(llamada.headers['X-Repartidor-Id'], '2')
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
  ]
  for (const [fetch, tipo] of casos) {
    await assert.rejects(crearApi({ fetch }).obtenerPedidos(2), { name: 'ErrorApi', tipo })
  }
  await assert.rejects(crearApi({ fetch: casos[5][0] }).obtenerPedidos(2), { message: 'Repartidor suspendido' })
})
