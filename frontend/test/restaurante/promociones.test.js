import assert from 'node:assert/strict'
import test from 'node:test'
import { prepararPromocion, textoAnuncio, textoFechas } from '../../src/restaurante/promociones.js'

const ESCRITO = { nombre: ' Lunes ', porcentaje: '20', inicio: '2026-12-14', fin: '2026-12-15', alcance: 'ALGUNOS' }

test('prepararPromocion: limpia lo escrito y pide lo que falta', () => {
  assert.deepEqual(prepararPromocion(ESCRITO, [3]), {
    nombre: 'Lunes', porcentaje: 20, inicio: '2026-12-14', fin: '2026-12-15', todoElMenu: false, productoIds: [3],
  })
  assert.deepEqual(prepararPromocion({ ...ESCRITO, alcance: 'TODO' }, [3]).productoIds, [])
  for (const mal of [{ nombre: ' ' }, { porcentaje: '12.5' }, { porcentaje: '' }, { fin: '' }, { fin: '2026-12-13' }]) {
    assert.throws(() => prepararPromocion({ ...ESCRITO, ...mal }, [3]))
  }
  assert.throws(() => prepararPromocion(ESCRITO, []), /al menos un producto/)
})

test('textos: fechas y anuncio', () => {
  assert.equal(textoFechas({ inicio: '2026-12-14', fin: '2026-12-14' }), 'Solo el lunes, 14 de diciembre')
  assert.match(textoFechas(ESCRITO), /^Del lunes, 14 de diciembre al martes, 15/)
  assert.equal(textoAnuncio(null), null)
  assert.equal(textoAnuncio({ porcentaje: 20, todoElMenu: true }), '20% de descuento')
  assert.equal(textoAnuncio({ porcentaje: 20, todoElMenu: false }), 'Hasta 20% de descuento')
})
