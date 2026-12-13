import assert from 'node:assert/strict'
import test from 'node:test'
import { ajustarMedidas } from '../src/fotos.js'
import { clavesDeFotos, prepararSolicitud, valoresIniciales } from '../src/solicitud.js'

const HOY = '2026-12-06'
const FOTOS = Object.fromEntries(
  ['INE_FRENTE', 'INE_REVERSO', 'LICENCIA_FRENTE', 'LICENCIA_REVERSO', 'POLIZA_SEGURO', 'NEGOCIO', 'NEGOCIO_3'].map((c) => [c, `img-${c}`]),
)
const UBICACION = { latitud: 17.65, longitud: -99.37 }
const BICI = { tipo: 'REPARTIDOR', nombre: 'Rosa', fechaNacimiento: '2008-12-06', tipoVehiculo: 'BICICLETA', aceptaAviso: 'si' }
const MOTO = {
  ...BICI, tipoVehiculo: 'MOTOCICLETA', vehiculoPropio: 'no', placas: 'ABC12', tieneLicencia: 'si', licenciaVence: HOY, seguroVence: HOY,
}
const NEGOCIO = {
  tipo: 'RESTAURANTE', nombre: 'La Cruz', giro: 'Otro', otroGiro: 'Huaraches', direccion: 'Centro', contacto: 'Luz', aceptaAviso: 'si',
}
const preparar = (v, extra) => prepararSolicitud(v, { fotos: FOTOS, ubicacion: UBICACION, hoy: HOY, ...extra })
const tipos = (s) => s.fotos.map((f) => f.tipo)

test('prepararSolicitud: cada quien manda solo sus datos y sus fotos', () => {
  const bici = preparar({ ...MOTO, tipoVehiculo: 'BICICLETA' })
  assert.deepEqual([bici.placas, bici.licenciaVence, tipos(bici)], [undefined, undefined, ['INE_FRENTE', 'INE_REVERSO']])
  const moto = preparar(MOTO)
  assert.deepEqual([moto.vehiculoPropio, moto.tieneLicencia, moto.fotos.length], [false, true, 5])
  const negocio = preparar(NEGOCIO)
  assert.deepEqual([negocio.giro, negocio.ubicacion, tipos(negocio)], ['Huaraches', UBICACION, ['INE_FRENTE', 'INE_REVERSO', 'NEGOCIO', 'NEGOCIO']])
})

test('prepararSolicitud: lo que falta se dice antes de subir las fotos', () => {
  const casos = [
    [{ ...BICI, nombre: ' ' }, /Falta el nombre/],
    [{ ...BICI, fechaNacimiento: '2008-12-07' }, /18 años/],
    [{ ...MOTO, tieneLicencia: 'no' }, /bicicleta/],
    [{ ...MOTO, vehiculoPropio: undefined }, /la moto es tuya/],
    [{ ...MOTO, licenciaVence: '2026-12-05' }, /licencia está vencida/],
    [{ ...MOTO, seguroVence: '' }, /Falta cuándo vence el seguro/],
    [{ ...BICI, aceptaAviso: undefined }, /aviso de privacidad/],
    [{ ...BICI }, /Falta la foto: INE, reverso/, { fotos: { INE_FRENTE: 'x' } }],
    [NEGOCIO, /Marca en el mapa/, { ubicacion: null }],
    [{ ...NEGOCIO, otroGiro: '' }, /giro/],
    [NEGOCIO, /Falta la foto: Fachada/, { fotos: { ...FOTOS, NEGOCIO: undefined } }],
  ]
  for (const [valores, mensaje, extra] of casos) assert.throws(() => preparar(valores, extra), mensaje)
})

test('corregir: se vuelve a llenar lo anterior y solo se mandan las fotos que cambian', () => {
  const fotosAnteriores = [['a', 'INE_FRENTE'], ['b', 'INE_REVERSO'], ['c', 'NEGOCIO'], ['d', 'NEGOCIO'], ['e', 'NEGOCIO']]
  const guardadas = clavesDeFotos(fotosAnteriores.map(([id, tipo]) => ({ id, tipo })))
  assert.deepEqual(guardadas, { INE_FRENTE: 'a', INE_REVERSO: 'b', NEGOCIO: 'c', NEGOCIO_2: 'd', NEGOCIO_3: 'e' })
  const negocio = preparar(NEGOCIO, { fotos: { INE_FRENTE: 'nueva' }, guardadas })
  assert.deepEqual([negocio.fotos, negocio.fotosGuardadas], [[{ tipo: 'INE_FRENTE', imagen: 'nueva' }], ['b', 'c', 'd', 'e']])
  assert.deepEqual(preparar(BICI, { fotos: {}, guardadas }).fotosGuardadas, ['a', 'b']) // cambió a repartidor: las del negocio no van

  assert.deepEqual(valoresIniciales(null), {})
  assert.equal(valoresIniciales({ tipo: 'RESTAURANTE', giro: 'Comida' }).giro, 'Comida')
  const { giro, otroGiro } = valoresIniciales({ tipo: 'RESTAURANTE', giro: 'Huaraches' })
  assert.deepEqual([giro, otroGiro], ['Otro', 'Huaraches'])
  const anterior = {
    tipo: 'REPARTIDOR', nombre: 'Rosa', fechaNacimiento: '1995-03-10', tipoVehiculo: 'MOTOCICLETA', vehiculoPropio: false, placas: 'ABC12',
    licenciaVence: HOY, seguroVence: HOY,
  }
  const otraVez = preparar({ ...valoresIniciales(anterior), tipo: 'REPARTIDOR', tipoVehiculo: 'MOTOCICLETA', aceptaAviso: 'si' })
  assert.deepEqual([otraVez.nombre, otraVez.placas, otraVez.vehiculoPropio], ['Rosa', 'ABC12', false])
})

test('ajustarMedidas: reduce sin deformar y nunca agranda', () => {
  assert.deepEqual(ajustarMedidas({ width: 4000, height: 3000 }, 1600), { width: 1600, height: 1200 })
  assert.deepEqual(ajustarMedidas({ width: 300, height: 600 }, 1600), { width: 300, height: 600 })
  assert.deepEqual(ajustarMedidas({ width: 10000, height: 1 }, 1600), { width: 1600, height: 1 })
})
