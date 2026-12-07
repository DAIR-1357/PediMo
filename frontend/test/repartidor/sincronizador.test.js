import assert from 'node:assert/strict'
import test from 'node:test'
import { ErrorApi } from '../../src/repartidor/api.js'
import { crearSincronizador } from '../../src/repartidor/sincronizador.js'

// Almacén en memoria: solo lo que usa el sincronizador. El de Dexie decide qué hacer con cada resultado.
function preparar({ cola = [], enviar, obtener } = {}) {
  const llamadas = []
  const estados = []
  const resueltos = []
  const almacen = {
    async encolar(repartidorId, datos) {
      const idCambio = `n${cola.length + 1}`
      cola.push({ idCambio, repartidorId, ...datos })
      return idCambio
    },
    leerPendientes: async (id, limite) => cola.filter((c) => c.repartidorId === id).slice(0, limite),
    async guardarResultados(pares) {
      for (const { cambio, respuesta } of pares) {
        resueltos.push([cambio.idCambio, respuesta.resultado])
        cola.splice(cola.indexOf(cambio), 1)
      }
    },
    async reemplazarPedidos(id, pedidos, fecha) {
      llamadas.push(['guardar', id, fecha])
    },
  }
  const aplicarTodos = async (cambios) => cambios.map((c) => ({ idCambio: c.idCambio, resultado: 'APLICADO' }))
  const api = {
    async enviarCambios(id, cambios) {
      llamadas.push(['enviar', id, cambios.map((c) => c.idCambio)])
      return (enviar || aplicarTodos)(cambios)
    },
    async obtenerPedidos(id) {
      llamadas.push(['obtener', id])
      if (obtener) await obtener()
      return { pedidos: [], sincronizadoEn: 'fecha' }
    },
  }
  const identidad = { id: 2 }
  const s = crearSincronizador({ almacen, api, leerRepartidorId: () => identidad.id, alCambiar: (e) => estados.push(e) })
  return { s, cola, llamadas, estados, resueltos, identidad }
}

const cambio = (idCambio, repartidorId = 2) => ({ idCambio, repartidorId })

test('envía la cola en orden y después descarga los pedidos', async () => {
  const p = preparar({ cola: [cambio('a'), cambio('b')] })
  await p.s.sincronizar()
  assert.deepEqual(p.llamadas, [['enviar', 2, ['a', 'b']], ['obtener', 2], ['guardar', 2, 'fecha']])
  assert.deepEqual(p.s.leerEstado(), { sincronizando: false, sinConexion: false, error: null })
})

test('más de 20 cambios: varios lotes en orden', async () => {
  const ids = Array.from({ length: 45 }, (_, i) => `c${i}`)
  const p = preparar({ cola: ids.map((id) => cambio(id)) })
  await p.s.sincronizar()
  const lotes = p.llamadas.filter(([t]) => t === 'enviar').map(([, , l]) => l)
  assert.deepEqual(lotes.map((l) => l.length), [20, 20, 5])
  assert.deepEqual(lotes.flat(), ids)
})

test('sin señal: conserva la cola y reenvía los mismos idCambio', async () => {
  let haySenal = false
  const p = preparar({
    cola: [cambio('a')],
    enviar: async (c) => {
      if (!haySenal) throw new ErrorApi('RED', 'Sin conexión')
      return [{ idCambio: c[0].idCambio, resultado: 'APLICADO' }]
    },
  })
  await p.s.sincronizar()
  assert.equal(p.cola.length, 1)
  assert.equal(p.s.leerEstado().sinConexion, true)
  assert.equal(p.llamadas.some(([t]) => t === 'obtener'), false)
  haySenal = true
  await p.s.sincronizar()
  assert.equal(p.cola.length, 0)
  assert.equal(p.s.leerEstado().sinConexion, false)
  assert.deepEqual(p.llamadas.filter(([t]) => t === 'enviar').map(([, , l]) => l), [['a'], ['a']])
})

test('respuesta incompleta: quita lo resuelto, conserva el resto y no entra en ciclo', async () => {
  const p = preparar({ cola: [cambio('a'), cambio('b')], enviar: async () => [{ idCambio: 'a', resultado: 'RECHAZADO', razon: 'x' }] })
  await p.s.sincronizar()
  assert.deepEqual(p.resueltos, [['a', 'RECHAZADO']])
  assert.deepEqual(p.cola.map((c) => c.idCambio), ['b'])
  assert.equal(p.llamadas.filter(([t]) => t === 'enviar').length, 1)
  assert.equal(p.s.leerEstado().sinConexion, false)
})

test('no envía cambios de otro repartidor, y sin id configurado no llama a la API', async () => {
  const p = preparar({ cola: [cambio('ajeno', 1)] })
  await p.s.sincronizar()
  assert.equal(p.cola.length, 1)
  assert.equal(p.llamadas.some(([t]) => t === 'enviar'), false)
  p.llamadas.length = 0
  p.identidad.id = null
  await p.s.sincronizar()
  assert.deepEqual(p.llamadas, [])
  assert.match(p.s.leerEstado().error, /Configura/)
})

test('un cambio registrado durante la sincronización se envía al terminar, sin envíos simultáneos', async () => {
  let liberar
  let veces = 0
  const p = preparar({ obtener: () => (veces++ === 0 ? new Promise((r) => { liberar = r }) : undefined) })
  const enCurso = p.s.sincronizar()
  while (!liberar) await new Promise((r) => setTimeout(r, 1))
  await p.s.registrarCambio({ pedidoId: 1, a: 'RECOGIDO' })
  assert.equal(p.llamadas.some(([t]) => t === 'enviar'), false)
  liberar()
  await enCurso
  assert.equal(p.cola.length, 0)
  assert.deepEqual(p.llamadas.map(([t]) => t), ['obtener', 'guardar', 'enviar', 'obtener', 'guardar'])
})

test('iniciar: reintenta con espera creciente, reacciona a "online" y se detiene', async (t) => {
  globalThis.window = new EventTarget()
  globalThis.document = new EventTarget()
  t.after(() => { delete globalThis.window; delete globalThis.document })
  const esperas = []
  let falla = true
  const almacen = { leerPendientes: async () => [], reemplazarPedidos: async () => {} }
  let llamadas = 0
  const api = { async obtenerPedidos() { llamadas++; if (falla) throw new ErrorApi('RED', 'x'); return { pedidos: [] } } }
  const s = crearSincronizador({ almacen, api, leerRepartidorId: () => 2, programar: (fn, ms) => { esperas.push(ms); return 1 }, cancelar: () => {} })
  const pausa = () => new Promise((r) => setTimeout(r, 5))
  const detener = s.iniciar()
  await pausa()
  await s.sincronizar()
  falla = false
  window.dispatchEvent(new Event('online'))
  await pausa()
  assert.deepEqual(esperas, [2000, 4000, 60000])
  detener()
  window.dispatchEvent(new Event('online'))
  await pausa()
  assert.equal(llamadas, 3)
})

test('tomar: guarda el pedido; con 409 no toca el almacén; si se pierde la respuesta, sincroniza', async () => {
  const eventos = []
  let respuesta
  const almacen = {
    guardarPedido: async (p) => eventos.push(['guardar', p.id]),
    leerPendientes: async () => [],
    reemplazarPedidos: async () => eventos.push(['reemplazar']),
  }
  const api = { tomarPedido: async () => respuesta(), obtenerPedidos: async () => ({ pedidos: [] }) }
  const s = crearSincronizador({ almacen, api, leerRepartidorId: () => 2 })
  const pausa = () => new Promise((r) => setTimeout(r, 5))

  respuesta = () => { throw new ErrorApi('PETICION', 'Ya tienes 2 pedidos activos') }
  await assert.rejects(s.tomarPedido(7), { message: 'Ya tienes 2 pedidos activos' })
  await pausa()
  assert.deepEqual(eventos, [])

  respuesta = () => { throw new ErrorApi('RED', 'Sin conexión') }
  await assert.rejects(s.tomarPedido(7), { tipo: 'RED' })
  await pausa()
  assert.deepEqual(eventos, [['reemplazar']])

  respuesta = () => ({ id: 7 })
  await s.tomarPedido(7)
  await pausa()
  assert.deepEqual(eventos, [['reemplazar'], ['guardar', 7], ['reemplazar']])
})

test('si la señal se va a media descarga, la respuesta que alcanzó a llegar no quita el aviso', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  let onLine = true
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { get onLine() { return onLine } } })
  t.after(() => Object.defineProperty(globalThis, 'navigator', original))
  const p = preparar({ obtener: async () => { onLine = false } })
  await p.s.sincronizar()
  assert.equal(p.s.leerEstado().sinConexion, true)
  onLine = true
  const q = preparar()
  await q.s.sincronizar()
  assert.equal(q.s.leerEstado().sinConexion, false)
})
