import assert from 'node:assert/strict'
import test from 'node:test'
import { formatoHora, formatoPesos } from '../src/formato.js'

test('formatoPesos: centavos enteros a pesos', () => {
  const casos = [
    [0, '$0.00'], [5, '$0.05'], [99, '$0.99'], [100, '$1.00'], [-5, '-$0.05'], [-120000, '-$1,200.00'],
    [33000, '$330.00'], [3000, '$30.00'], [2700, '$27.00'], [300, '$3.00'], // ejemplo de $300 a 2 km
    [99999, '$999.99'], [100000, '$1,000.00'], [123456789, '$1,234,567.89'],
  ]
  for (const [centavos, texto] of casos) assert.equal(formatoPesos(centavos), texto)
})

test('formatoPesos: rechaza lo que no sean centavos enteros', () => {
  for (const malo of [1.5, NaN, '300', null, undefined]) assert.throws(() => formatoPesos(malo), TypeError)
})

test('formatoHora: hora del teléfono, sin fecha', () => {
  assert.match(formatoHora(new Date(2026, 11, 7, 23, 5).toISOString()), /^11:05\sp\.\s?m\.$/)
})
