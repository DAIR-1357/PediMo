import assert from 'node:assert/strict'
import test from 'node:test'
import { setImmediate as turno } from 'node:timers/promises'
import { escucharCambios } from '../src/tiempoReal.js'

const asentar = async () => { for (let i = 0; i < 5; i++) await turno() }

/** Página y relojes simulados. responder(n) da la respuesta de la conexión n (desde 0); por defecto, una que sigue abierta. */
async function preparar(t, { responder, visible = true, token = 'abc' } = {}) {
  const ventana = new EventTarget()
  const documento = Object.assign(new EventTarget(), { visibilityState: visible ? 'visible' : 'hidden' })
  Object.assign(globalThis, { window: ventana, document: documento })
  const relojes = new Map()
  const conexiones = []
  const avisos = []
  let consecutivo = 0

  async function fetch(url, opciones) {
    const conexion = { url, opciones }
    const n = conexiones.push(conexion) - 1
    if (responder) {
      const r = await responder(n)
      if (r) return r
    }
    const cuerpo = new ReadableStream({ start: (c) => { conexion.flujo = c } })
    opciones.signal.addEventListener('abort', () => conexion.flujo.error(new Error('cortada')))
    return new Response(cuerpo, { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } })
  }
  const detener = escucharCambios({
    url: '/api/x/eventos', token, fetch,
    alAvisar: (a) => avisos.push(a),
    programar: (fn, ms) => { relojes.set(++consecutivo, { fn, ms }); return consecutivo },
    cancelar: (id) => relojes.delete(id),
  })
  t.after(() => {
    detener()
    delete globalThis.window
    delete globalThis.document
  })
  await asentar()

  return {
    conexiones, avisos, detener, ventana,
    esperas: () => [...relojes.values()].map((r) => r.ms).sort((a, b) => a - b),
    /** Cumple el reloj de esa espera. */
    async cumplir(ms) {
      const [id, reloj] = [...relojes].find(([, r]) => r.ms === ms) ?? assert.fail(`No hay espera de ${ms}`)
      relojes.delete(id)
      reloj.fn()
      await asentar()
    },
    async recibir(texto) {
      conexiones.at(-1).flujo.enqueue(new TextEncoder().encode(texto))
      await asentar()
    },
    async mostrar(si) {
      documento.visibilityState = si ? 'visible' : 'hidden'
      documento.dispatchEvent(new Event('visibilitychange'))
      await asentar()
    },
  }
}

test('envía el token en el encabezado y avisa al conectar', async (t) => {
  const p = await preparar(t)
  assert.equal(p.conexiones[0].url, '/api/x/eventos')
  assert.deepEqual(p.conexiones[0].opciones.headers, { Authorization: 'Bearer abc' })
  await p.cumplir(300)
  assert.deepEqual(p.avisos, ['pedidos', 'disponibles', 'chat'])
})

test('el enlace del cliente no lleva token', async (t) => {
  const p = await preparar(t, { token: null })
  assert.deepEqual(p.conexiones[0].opciones.headers, {})
})

test('une avisos partidos, agrupa los seguidos e ignora latidos y desconocidos', async (t) => {
  const p = await preparar(t)
  await p.cumplir(300)
  p.avisos.length = 0
  await p.recibir(':\n\ndata: ped')
  await p.recibir('idos\n')
  assert.ok(!p.esperas().includes(300))
  await p.recibir('\ndata: pedidos\n\ndata: otro\n\n')
  await p.cumplir(300)
  assert.deepEqual(p.avisos, ['pedidos'])
  await p.recibir(':\n\n')
  assert.deepEqual(p.esperas(), [60_000])
})

test('sin latidos corta, reconecta y vuelve a avisar', async (t) => {
  const p = await preparar(t)
  await p.cumplir(300)
  await p.cumplir(60_000)
  assert.ok(p.conexiones[0].opciones.signal.aborted)
  await p.cumplir(1000)
  assert.equal(p.conexiones.length, 2)
  await p.cumplir(300)
  assert.equal(p.avisos.length, 6)
})

test('espera más tras cada falla, también si la conexión se corta apenas abre', async (t) => {
  const p = await preparar(t, {
    responder: (n) => {
      if (n === 0) throw new TypeError('sin red')
      if (n === 1) return new Response('<html>', { headers: { 'Content-Type': 'text/html' } })
      if (n === 2) return new Response('<html>', { status: 401 }) // portal cautivo, no la API
      if (n === 3) return new Response(':\n\n', { headers: { 'Content-Type': 'text/event-stream' } })
      return null
    },
  })
  for (const ms of [1000, 2000, 4000, 8000]) await p.cumplir(ms)
  assert.equal(p.conexiones.length, 5)
  // Con el segundo latido la conexión ya se considera buena.
  await p.recibir(':\n\n')
  await p.recibir(':\n\n')
  p.conexiones[4].flujo.close()
  await asentar()
  await p.cumplir(1000)
  assert.equal(p.conexiones.length, 6)
})

for (const status of [401, 403, 404]) {
  test(`con ${status} de la API no insiste`, async (t) => {
    const p = await preparar(t, { responder: () => Response.json({ ok: false, error: 'no' }, { status }) })
    assert.deepEqual(p.esperas(), [])
    p.ventana.dispatchEvent(new Event('online'))
    await p.mostrar(true)
    assert.equal(p.conexiones.length, 1)
    assert.deepEqual(p.avisos, [])
  })
}

test('cierra al ocultar la pantalla y vuelve a conectar al mostrarla', async (t) => {
  const p = await preparar(t, { visible: false })
  assert.equal(p.conexiones.length, 0)
  await p.mostrar(true)
  assert.equal(p.conexiones.length, 1)
  await p.mostrar(false)
  assert.ok(p.conexiones[0].opciones.signal.aborted)
  await p.cumplir(300)
  assert.deepEqual(p.esperas(), [])
  await p.mostrar(true)
  assert.equal(p.conexiones.length, 2)
})

test('al recuperar señal reemplaza la conexión, y al detener no queda nada', async (t) => {
  const p = await preparar(t)
  p.ventana.dispatchEvent(new Event('online'))
  await asentar()
  assert.deepEqual(p.conexiones.map((c) => c.opciones.signal.aborted), [true, false])
  p.detener()
  await asentar()
  assert.ok(p.conexiones[1].opciones.signal.aborted)
  assert.deepEqual(p.esperas(), [])
  p.ventana.dispatchEvent(new Event('online'))
  await asentar()
  assert.equal(p.conexiones.length, 2)
})
