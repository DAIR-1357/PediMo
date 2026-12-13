import assert from 'node:assert/strict'
import test from 'node:test'
import { enlaceRespuesta, enlaceSoporte, leerContacto, prepararReporte } from '../src/soporte.js'

test('leerContacto: solo con un teléfono de 10 dígitos', () => {
  assert.deepEqual(leerContacto({ VITE_SOPORTE_TELEFONO: '747 999-9999', VITE_SOPORTE_HORARIO: ' De 9 a 21 h ' }), {
    telefono: '7479999999', horario: 'De 9 a 21 h',
  })
  assert.deepEqual(leerContacto({ VITE_SOPORTE_TELEFONO: '7479999999' }), { telefono: '7479999999', horario: null })
  for (const telefono of [undefined, '', '123', '74799999999', 'teléfono']) {
    assert.equal(leerContacto({ VITE_SOPORTE_TELEFONO: telefono, VITE_SOPORTE_HORARIO: 'x' }), null, telefono)
  }
  assert.equal(leerContacto(undefined), null)
})

const mensajeDe = (enlace) => new URL(enlace).searchParams.get('text')

test('enlaces de WhatsApp: a soporte con el folio, sin la descripción, y a quien reportó', () => {
  assert.match(enlaceSoporte('7479999999'), /^https:\/\/wa\.me\/527479999999\?/)
  const mensaje = mensajeDe(enlaceSoporte('7479999999', { id: 12, categoria: 'APP', descripcion: 'secreto' }))
  assert.equal(mensaje, 'Hola, soporte de Pedimo. Envié el reporte 12: La app falla.')
  const respuesta = enlaceRespuesta({ id: 12, autor: { nombre: 'Ana & Luis', telefono: '7471234567' } })
  assert.match(respuesta, /^https:\/\/wa\.me\/527471234567\?/)
  assert.equal(mensajeDe(respuesta), 'Hola, Ana & Luis. Te escribo de Pedimo por tu reporte 12.')
})

test('prepararReporte: pedido opcional y mensajes claros', () => {
  const valores = { categoria: 'PEDIDO', descripcion: ' No contesta ', pedido: ' 7 ' }
  assert.deepEqual(prepararReporte(valores), { categoria: 'PEDIDO', descripcion: 'No contesta', pedidoId: 7 })
  assert.equal(prepararReporte({ ...valores, pedido: '' }).pedidoId, null)
  assert.throws(() => prepararReporte({ ...valores, categoria: '' }), /tipo de problema/)
  assert.throws(() => prepararReporte({ ...valores, descripcion: '  ' }), /Describe/)
  for (const pedido of ['abc', '0', '-1', '1.5']) assert.throws(() => prepararReporte({ ...valores, pedido }), /número de pedido/)
})
