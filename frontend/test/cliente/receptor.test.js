import assert from 'node:assert/strict'
import test from 'node:test'
import { leerReceptor } from '../../src/cliente/receptor.js'

test('leerReceptor: pide nombre y teléfono completos', () => {
  assert.deepEqual(leerReceptor({ nombre: ' Carmen ', telefono: '747 222 3344 ' }), { nombre: 'Carmen', telefono: '747 222 3344' })
  assert.throws(() => leerReceptor({ nombre: ' ', telefono: '7472223344' }), /nombre/)
  assert.throws(() => leerReceptor({ nombre: 'Carmen', telefono: '747 222' }), /10 dígitos/)
})
