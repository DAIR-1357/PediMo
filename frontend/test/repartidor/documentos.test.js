import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prepararDocumento, textoEstadoRevision } from '../../src/repartidor/documentos.js'

test('prepararDocumento: manda las fotos de ese documento y en orden', () => {
  const fotos = { LICENCIA_REVERSO: 'b', LICENCIA_FRENTE: 'a', POLIZA_SEGURO: 'c' }
  assert.deepEqual(prepararDocumento({ tipo: 'LICENCIA', venceEn: '2028-01-31', fotos, idRegistro: 'x' }), {
    idRegistro: 'x', tipo: 'LICENCIA', venceEn: '2028-01-31', fotos: [{ tipo: 'LICENCIA_FRENTE', imagen: 'a' }, { tipo: 'LICENCIA_REVERSO', imagen: 'b' }],
  })
})

test('prepararDocumento: exige la fecha y cada foto', () => {
  assert.throws(() => prepararDocumento({ tipo: 'SEGURO', venceEn: '', fotos: { POLIZA_SEGURO: 'c' } }), /cuándo vence/)
  assert.throws(() => prepararDocumento({ tipo: 'LICENCIA', venceEn: '2028-01-31', fotos: { LICENCIA_FRENTE: 'a' } }), /Reverso/)
})

test('textoEstadoRevision: nombres que lee el repartidor', () => {
  assert.equal(textoEstadoRevision('PENDIENTE'), 'En revisión')
  assert.equal(textoEstadoRevision('RECHAZADA'), 'Rechazado')
})
