// Avisos de pedido nuevo en la app, con un complemento falso.

import assert from 'node:assert/strict'
import test from 'node:test'
import { activarAvisos, apagarAvisos, atenderAvisos } from '../src/avisos.js'

function pushFalso(permiso, respuesta = permiso) {
  const llamadas = []
  const oyentes = {}
  const anotar = (nombre, valor) => async () => {
    llamadas.push(nombre)
    return valor
  }
  return {
    llamadas,
    emitir: (evento, datos) => oyentes[evento](datos),
    addListener: (evento, fn) => { oyentes[evento] = fn },
    checkPermissions: async () => ({ receive: permiso }),
    requestPermissions: anotar('pedir', { receive: respuesta }),
    createChannel: anotar('canal'),
    register: anotar('registrar'),
    unregister: anotar('quitar'),
    removeAllDeliveredNotifications: anotar('limpiar'),
  }
}

test('pide permiso solo la primera vez y no registra el teléfono si lo niegan', async () => {
  const casos = [
    ['prompt', 'granted', true, ['pedir', 'canal', 'registrar']],
    ['prompt', 'denied', false, ['pedir']],
    ['granted', 'granted', true, ['canal', 'registrar']],
    ['prompt-with-rationale', 'granted', false, []], // ya dijo que no
    ['denied', 'denied', false, []],
  ]
  for (const [permiso, respuesta, esperado, llamadas] of casos) {
    const push = pushFalso(permiso, respuesta)
    assert.equal(await activarAvisos(async () => {}, push), esperado)
    assert.deepEqual(push.llamadas, llamadas, permiso)
  }
})

test('guarda el token con la sesión actual, resiste que falle y después de salir ya no lo guarda', async () => {
  const push = pushFalso('granted')
  const guardados = []
  atenderAvisos({ push, ir: () => {}, avisar: () => {} })
  await activarAvisos(async (t) => { guardados.push(t) }, push)
  await push.emitir('registration', { value: 'uno' })
  await activarAvisos(async () => { throw new Error('sin señal') }, push)
  await push.emitir('registration', { value: 'dos' })
  await apagarAvisos(push)
  await push.emitir('registration', { value: 'tres' })
  assert.deepEqual(guardados, ['uno'])
  assert.deepEqual(push.llamadas.slice(-2), ['quitar', 'limpiar'])
})

test('al llegar recarga la lista; al tocarlo, además abre su ruta', () => {
  const push = pushFalso('granted')
  const hechos = []
  atenderAvisos({ push, ir: (ruta) => hechos.push(ruta), avisar: () => hechos.push('recargar') })
  push.emitir('pushNotificationReceived', {})
  push.emitir('pushNotificationActionPerformed', {})
  assert.deepEqual(hechos, ['recargar', '#/disponibles', 'recargar'])
  const abrir = (ruta) => {
    hechos.length = 0
    push.emitir('pushNotificationActionPerformed', { notification: { data: { ruta } } })
    return hechos[0]
  }
  assert.equal(abrir('#/c/pedido/7'), '#/c/pedido/7')
  for (const mala of ['https://otro.com', '#/c/../x y', 7]) assert.equal(abrir(mala), '#/disponibles')
})
