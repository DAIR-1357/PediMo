import assert from 'node:assert/strict'
import test from 'node:test'
import { agregarRango, cambiarHora, copiarATodos, horarioInicial, prepararHorario, quitarRango, textoApertura } from '../../src/restaurante/horario.js'
import { porAceptarPrimero } from '../../src/restaurante/textos.js'

test('horario: agregar, cambiar, quitar y copiar no modifican el anterior', () => {
  const vacio = {}
  const uno = agregarRango(vacio, '1')
  assert.deepEqual(vacio, {})
  const tarde = cambiarHora(uno, '1', 0, 1, '02:00')
  assert.deepEqual(tarde, { 1: [['09:00', '02:00']] })
  assert.deepEqual(uno, { 1: [['09:00', '18:00']] })
  assert.deepEqual(copiarATodos(tarde, '1')[0], [['09:00', '02:00']])
  assert.deepEqual(quitarRango(tarde, '1', 0), { 1: [] })
})

test('prepararHorario: los siete días; avisa de horas vacías, iguales o ningún día', () => {
  assert.deepEqual(Object.keys(prepararHorario({ 1: [['09:00', '18:00']] })).sort(), ['0', '1', '2', '3', '4', '5', '6'])
  assert.deepEqual(prepararHorario(horarioInicial()), horarioInicial())
  assert.throws(() => prepararHorario({ 2: [['09:00', '']] }), /Martes: escribe/)
  assert.throws(() => prepararHorario({ 0: [['09:00', '09:00']] }), /Domingo: la hora/)
  assert.throws(() => prepararHorario({ 1: [] }), /al menos un día/)
})

test('textoApertura: hoy, otro día o sin dato', () => {
  assert.equal(textoApertura({ dia: 'lunes', hora: '08:00', hoy: true }), 'Abre hoy a las 08:00')
  assert.equal(textoApertura({ dia: 'lunes', hora: '08:00', hoy: false }), 'Abre el lunes a las 08:00')
  assert.equal(textoApertura(null), null)
})

test('porAceptarPrimero: los que esperan respuesta van antes y los demás conservan su orden', () => {
  const pedidos = [{ id: 1, estado: 'ENTREGADO' }, { id: 2, estado: 'POR_CONFIRMAR' }, { id: 3, estado: 'PENDIENTE' }]
  assert.deepEqual(porAceptarPrimero(pedidos).map((p) => p.id), [2, 1, 3])
})
