import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import test from 'node:test'
import { leerBase64 } from '../../src/admin/archivos.js'
import { abrirArchivo, guardarAncho, leerAncho } from '../../src/restaurante/descargas.js'
import { formatoMes, sumarDias, textoFranja } from '../../src/restaurante/textos.js'

function ventanaDe({ bloqueada = false } = {}) {
  const pestana = { location: { href: '' }, cerrada: false, close() { this.cerrada = true } }
  return { pestana, location: { origin: 'https://pedimo.mx', href: 'inicio' }, open: () => (bloqueada ? null : pestana) }
}

test('en la web el archivo se abre en otra pestaña, que se cierra si falla', async () => {
  const v = ventanaDe()
  await abrirArchivo(async () => '/api/descargas/x', { app: false, ventana: v, origen: '' })
  assert.deepEqual([v.pestana.location.href, v.pestana.opener, v.location.href], ['https://pedimo.mx/api/descargas/x', null, 'inicio'])
  const falla = ventanaDe()
  await assert.rejects(abrirArchivo(async () => { throw new Error('No hay pedidos') }, { app: false, ventana: falla, origen: '' }), /No hay pedidos/)
  assert.equal(falla.pestana.cerrada, true)
  await assert.rejects(abrirArchivo(() => assert.fail('no debe pedirlo'), { app: false, ventana: ventanaDe({ bloqueada: true }), origen: '' }), /bloqueó/)
})

test('en la app se sale al navegador del teléfono con la dirección completa', async () => {
  const v = ventanaDe()
  await abrirArchivo(async () => '/api/descargas/x', { app: true, ventana: v, origen: 'https://api.pedimo.mx' })
  assert.equal(v.location.href, 'https://api.pedimo.mx/api/descargas/x')
})

test('recuerda el ancho del papel y desconfía de lo guardado', () => {
  const m = new Map()
  const a = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }
  assert.equal(leerAncho(a), 58)
  guardarAncho(80, a)
  assert.equal(leerAncho(a), 80)
  guardarAncho(70, a)
  assert.equal(leerAncho(a), 58)
})

test('franjas, meses y días', () => {
  assert.deepEqual([0, 11, 12, 14, 23].map(textoFranja), ['De 12 a 1 am', 'De 11 am a 12 pm', 'De 12 a 1 pm', 'De 2 a 3 pm', 'De 11 pm a 12 am'])
  assert.equal(formatoMes('2026-11'), 'noviembre de 2026')
  assert.equal(sumarDias('2026-12-28', 6), '2027-01-03')
})

test('leerBase64: igual que el original, y avisa si falta o pesa de más', async () => {
  const bytes = Buffer.from(Array.from({ length: 20_000 }, (_, i) => i % 256))
  assert.equal(await leerBase64(new Blob([bytes]), 'PDF'), bytes.toString('base64'))
  await assert.rejects(leerBase64(new Blob([]), 'PDF'), /Elige el PDF/)
  await assert.rejects(leerBase64(new Blob([Buffer.alloc(1024 * 1024 + 1)]), 'XML'), /1 MB/)
})
