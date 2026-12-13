import assert from 'node:assert/strict'
import test from 'node:test'
import { enlacePunto, enlaceRuta } from '../../src/repartidor/navegacion.js'
import { CAUSA_AUSENTE, prepararCambio } from '../../src/repartidor/reglas.js'
import { textoFalta } from '../../src/useFalta.js'

test('enlaceRuta: con punto, sin punto y en bicicleta', () => {
  const ubicacion = { latitud: 17.676, longitud: -99.38 }
  assert.equal(enlaceRuta({ ubicacion, direccion: 'Calle 5' }), 'https://www.google.com/maps/dir/?api=1&destination=17.676%2C-99.38&travelmode=driving')
  assert.equal(new URL(enlaceRuta({ ubicacion: null, direccion: 'Calle 5 #3 & Centro' })).searchParams.get('destination'), 'Calle 5 #3 & Centro, Atliaca, Guerrero')
  assert.equal(new URL(enlaceRuta({ direccion: 'Calle 5' }, 'BICICLETA')).searchParams.has('travelmode'), false)
  assert.equal(enlacePunto(ubicacion), 'https://www.google.com/maps/search/?api=1&query=17.676,-99.38')
})

test('ausente: solo recogido y después de avisar', () => {
  const pedido = { id: 1, estado: 'RECOGIDO', metodoPago: 'TARJETA', esperaHasta: '2026-12-14T18:10:00.000Z' }
  const cancelar = { a: 'CANCELADO', motivo: 'No salió', causa: CAUSA_AUSENTE }
  assert.deepEqual(prepararCambio(pedido, [], cancelar), { pedidoId: 1, ...cancelar })
  assert.throws(() => prepararCambio({ ...pedido, esperaHasta: null }, [], cancelar), /Primero avisa/)
  assert.throws(() => prepararCambio({ ...pedido, estado: 'ASIGNADO' }, [], cancelar), /Primero avisa/)
})

test('textoFalta', () => assert.deepEqual([600000, 65000, 900, 0].map(textoFalta), ['10:00', '1:05', '0:01', '0:00']))
