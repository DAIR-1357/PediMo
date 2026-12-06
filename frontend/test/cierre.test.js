import assert from 'node:assert/strict'
import test from 'node:test'
import { avisoNoIncluidos, diaLocal, lineaEfectivo } from '../src/cierre.js'
import { registrarServiceWorker } from '../src/registroServiceWorker.js'

test('lineaEfectivo: negativo se muestra como deuda de la plataforma, sin signo', () => {
  assert.deepEqual(lineaEfectivo(300), { etiqueta: 'Efectivo a entregar', monto: '$3.00' })
  assert.deepEqual(lineaEfectivo(0), { etiqueta: 'Efectivo a entregar', monto: '$0.00' })
  assert.deepEqual(lineaEfectivo(-500), { etiqueta: 'La plataforma te debe', monto: '$5.00' })
})

test('avisoNoIncluidos: cuenta lo que está por enviar y lo que tiene error', () => {
  const [p, e] = [{ estado: 'PENDIENTE' }, { estado: 'ERROR' }]
  assert.equal(avisoNoIncluidos([]), null)
  assert.equal(avisoNoIncluidos([p]), 'Este cierre no incluye 1 cambio por enviar.')
  assert.equal(avisoNoIncluidos([e, e]), 'Este cierre no incluye 2 cambios con error.')
  assert.equal(avisoNoIncluidos([p, e, p]), 'Este cierre no incluye 2 cambios por enviar ni 1 cambio con error.')
})

test('diaLocal: usa el día del teléfono', () => {
  assert.equal(diaLocal(new Date(2026, 0, 5, 23, 59)), '2026-01-05')
  assert.equal(diaLocal(new Date(2026, 11, 31, 0, 0)), '2026-12-31')
})

test('service worker: solo se registra en producción', async () => {
  const registrados = []
  const contenedor = { register: async (url) => registrados.push(url) }
  assert.equal(await registrarServiceWorker({ produccion: false, contenedor }), false)
  assert.equal(await registrarServiceWorker({ produccion: true, contenedor: undefined }), false)
  assert.deepEqual(registrados, [])
  assert.equal(await registrarServiceWorker({ produccion: true, contenedor }), true)
  assert.deepEqual(registrados, ['/sw.js'])
})
