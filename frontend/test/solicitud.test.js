import assert from 'node:assert/strict'
import test from 'node:test'
import { ajustarMedidas } from '../src/fotos.js'
import { prepararSolicitud } from '../src/solicitud.js'

const HOY = '2026-12-06'
const FOTOS = Object.fromEntries(
  ['INE_FRENTE', 'INE_REVERSO', 'LICENCIA_FRENTE', 'LICENCIA_REVERSO', 'POLIZA_SEGURO', 'NEGOCIO', 'NEGOCIO_3'].map((c) => [c, `img-${c}`]),
)
const UBICACION = { latitud: 17.65, longitud: -99.37 }
const BICI = { tipo: 'REPARTIDOR', nombre: 'Rosa', fechaNacimiento: '2008-12-06', tipoVehiculo: 'BICICLETA', telefono: '747 111 2233', aceptaAviso: 'si' }
const MOTO = {
  ...BICI, tipoVehiculo: 'MOTOCICLETA', vehiculoPropio: 'no', placas: 'ABC12', tieneLicencia: 'si', licenciaVence: HOY, seguroVence: HOY,
}
const NEGOCIO = {
  tipo: 'RESTAURANTE', nombre: 'La Cruz', giro: 'Otro', otroGiro: 'Huaraches', direccion: 'Centro', contacto: 'Luz', telefono: '7471112233', aceptaAviso: 'si',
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
    [{ ...BICI, telefono: '123' }, /10 dígitos/],
    [{ ...BICI, aceptaAviso: undefined }, /aviso de privacidad/],
    [{ ...BICI }, /Falta la foto: INE, reverso/, { fotos: { INE_FRENTE: 'x' } }],
    [NEGOCIO, /Marca en el mapa/, { ubicacion: null }],
    [{ ...NEGOCIO, otroGiro: '' }, /giro/],
    [NEGOCIO, /Falta la foto: Fachada/, { fotos: { ...FOTOS, NEGOCIO: undefined } }],
  ]
  for (const [valores, mensaje, extra] of casos) assert.throws(() => preparar(valores, extra), mensaje)
})

test('ajustarMedidas: reduce sin deformar y nunca agranda', () => {
  assert.deepEqual(ajustarMedidas({ width: 4000, height: 3000 }, 1600), { width: 1600, height: 1200 })
  assert.deepEqual(ajustarMedidas({ width: 300, height: 600 }, 1600), { width: 300, height: 600 })
  assert.deepEqual(ajustarMedidas({ width: 10000, height: 1 }, 1600), { width: 1600, height: 1 })
})
