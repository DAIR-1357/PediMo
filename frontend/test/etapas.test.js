import assert from 'node:assert/strict'
import test from 'node:test'
import { etapaCliente, textoAntiguedad } from '../src/etapas.js'
import { formatoHora } from '../src/formato.js'

const AHORA = new Date('2026-12-14T18:00:00Z')
const ACEPTADO = '2026-12-14T17:50:00Z'
const LISTO = '2026-12-14T18:20:00Z'

test('etapaCliente: antes de que el negocio acepte', () => {
  assert.deepEqual(etapaCliente({ estado: 'PAGO_PENDIENTE' }, AHORA), { texto: 'Esperando tu pago', paso: null, detalle: null })
  assert.deepEqual(etapaCliente({ estado: 'POR_CONFIRMAR' }, AHORA), { texto: 'Esperando que el negocio acepte', paso: null, detalle: null })
})

test('etapaCliente: programado para más tarde hasta que se ofrece a los repartidores', () => {
  const programadoPara = '2026-12-14T21:30:00Z'
  assert.equal(etapaCliente({ estado: 'POR_CONFIRMAR', programadoPara }, AHORA).detalle, `Para hoy a las ${formatoHora(programadoPara)}`)
  const p = { estado: 'PENDIENTE', programadoPara, aceptadoEn: ACEPTADO, listoEstimado: '2026-12-14T21:15:00Z' }
  assert.equal(etapaCliente({ ...p, apartado: true }, AHORA).texto, `Programado para hoy a las ${formatoHora(programadoPara)}`)
  assert.equal(etapaCliente({ ...p, apartado: false }, AHORA).detalle, 'Buscando repartidor')
})

test('etapaCliente: en preparación hasta la hora que dio el negocio, con quién va por él', () => {
  const p = { estado: 'PENDIENTE', aceptadoEn: ACEPTADO, listoEstimado: LISTO }
  assert.deepEqual(etapaCliente(p, AHORA), { texto: `En preparación · listo ~${formatoHora(LISTO)}`, paso: 1, detalle: 'Buscando repartidor' })
  assert.equal(etapaCliente({ ...p, estado: 'ASIGNADO' }, AHORA).detalle, 'El repartidor va por tu pedido')

  const despues = new Date('2026-12-14T18:21:00Z')
  assert.deepEqual(etapaCliente(p, despues), { texto: 'Buscando repartidor', paso: 1, detalle: null })
  assert.deepEqual(etapaCliente({ ...p, estado: 'ASIGNADO' }, despues), { texto: 'El repartidor va por tu pedido', paso: 1, detalle: null })
})

test('etapaCliente: pedidos que registra el negocio, sin hora estimada', () => {
  assert.deepEqual(etapaCliente({ estado: 'PENDIENTE' }, AHORA), { texto: 'Buscando repartidor', paso: 0, detalle: null })
  assert.deepEqual(etapaCliente({ estado: 'ASIGNADO', aceptadoEn: null, listoEstimado: null }, AHORA).paso, 0)
})

test('etapaCliente: en camino y ya casi llega', () => {
  assert.deepEqual(etapaCliente({ estado: 'RECOGIDO', porLlegar: null }, AHORA), { texto: 'En camino', paso: 2, detalle: null })
  assert.deepEqual(etapaCliente({ estado: 'RECOGIDO', porLlegar: false }, AHORA).texto, 'En camino')
  assert.deepEqual(etapaCliente({ estado: 'RECOGIDO', porLlegar: true }, AHORA), { texto: 'Ya casi llega', paso: 2, detalle: null })
})

test('etapaCliente: terminados, con el motivo si lo hay', () => {
  assert.deepEqual(etapaCliente({ estado: 'ENTREGADO' }, AHORA), { texto: 'Entregado', paso: 3, detalle: null })
  assert.deepEqual(etapaCliente({ estado: 'CANCELADO', motivo: 'Cancelado por el cliente' }, AHORA), { texto: 'Cancelado', paso: null, detalle: 'Cancelado por el cliente' })
  assert.equal(etapaCliente({ estado: 'RECHAZADO', motivo: 'Sin gas' }, AHORA).detalle, 'Sin gas')
  assert.equal(etapaCliente({ estado: 'DEVUELTO' }, AHORA).texto, 'No se entregó')
})

test('textoAntiguedad: solo después de un minuto', () => {
  assert.equal(textoAntiguedad('2026-12-14T17:59:30Z', AHORA), null)
  assert.equal(textoAntiguedad('2026-12-14T17:58:10Z', AHORA), 'Ubicación de hace 1 min')
  assert.equal(textoAntiguedad('2026-12-14T17:55:00Z', AHORA), 'Ubicación de hace 5 min')
})

test('etapaCliente: si pasa por él al negocio, de preparar a listo, sin hablar de repartidores', () => {
  const p = { estado: 'PENDIENTE', tipoEntrega: 'RECOGER', aceptadoEn: '2026-12-10T18:00:00Z', listoEstimado: LISTO, listoEn: null }
  assert.deepEqual(etapaCliente(p, AHORA), { texto: `En preparación · listo ~${formatoHora(LISTO)}`, paso: 1, detalle: 'Te avisaremos cuando puedas pasar por él.' })
  assert.equal(etapaCliente(p, new Date('2030-01-01')).texto, 'En preparación')
  const listo = { ...p, listoEn: LISTO, recogerAntesDe: LISTO }
  assert.deepEqual(etapaCliente(listo, AHORA), { texto: 'Listo: ya puedes pasar por él', paso: 2, detalle: `El negocio te lo guarda hasta las ${formatoHora(LISTO)}` })
  assert.equal(etapaCliente({ ...listo, estado: 'ENTREGADO' }, AHORA).paso, 3)
})
