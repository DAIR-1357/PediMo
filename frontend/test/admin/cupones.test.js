import assert from 'node:assert/strict'
import test from 'node:test'
import { prepararCupon, prepararLimites, textoDescuento } from '../../src/admin/cupones.js'

const ESCRITO = { codigo: ' hola50 ', tipo: 'MONTO', monto: '50', inicio: '2026-12-14', fin: '2026-12-31', minimo: '', usosTotales: '20', usosPorCliente: '1' }

test('prepararCupon: código en mayúsculas y centavos; el de envío no lleva cantidad', () => {
  assert.deepEqual(prepararCupon(ESCRITO), {
    codigo: 'HOLA50', tipo: 'MONTO', montoCentavos: 5000, inicio: '2026-12-14', fin: '2026-12-31', minimoCentavos: 0, usosTotales: 20, usosPorCliente: 1,
  })
  assert.equal('montoCentavos' in prepararCupon({ ...ESCRITO, tipo: 'ENVIO_GRATIS', monto: undefined }), false)
  for (const mal of [{ codigo: 'AB' }, { codigo: 'ÑANDÚ1' }, { monto: '' }, { inicio: '' }, { fin: '' }, { fin: '2026-12-13' }, { usosTotales: '' }, { usosTotales: '0' }, { usosPorCliente: '21' }, { minimo: 'x' }]) {
    assert.throws(() => prepararCupon({ ...ESCRITO, ...mal }), Error, JSON.stringify(mal))
  }
})

test('prepararLimites: solo lo que se puede cambiar después', () => {
  assert.deepEqual(prepararLimites({ fin: '2027-01-05', minimo: '150.50', usosTotales: '30', usosPorCliente: '2' }), {
    fin: '2027-01-05', minimoCentavos: 15050, usosTotales: 30, usosPorCliente: 2,
  })
})

test('textoDescuento', () => {
  assert.equal(textoDescuento({ tipo: 'MONTO', montoCentavos: 5000 }), '$50.00 de descuento')
  assert.equal(textoDescuento({ tipo: 'ENVIO_GRATIS', montoCentavos: null }), 'Envío gratis')
})
