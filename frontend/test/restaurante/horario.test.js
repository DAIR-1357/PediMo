import assert from 'node:assert/strict'
import test from 'node:test'
import { agregarFecha, agregarRango, cambiarHora, copiarATodos, horarioInicial, prepararHorario, quitarFecha, quitarRango, textoApertura, textoRangos } from '../../src/restaurante/horario.js'
import { separarPedidos, textoEstadoDe } from '../../src/restaurante/textos.js'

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

test('separarPedidos: los que esperan respuesta van antes, y los programados aparte por hora', () => {
  const pedidos = [{ id: 1, estado: 'ENTREGADO' }, { id: 2, estado: 'POR_CONFIRMAR' }, { id: 3, estado: 'PENDIENTE' },
    { id: 4, estado: 'PENDIENTE', apartado: true, programadoPara: '2026-12-14T22:00:00Z' }, { id: 5, estado: 'PENDIENTE', apartado: true, programadoPara: '2026-12-14T20:00:00Z' }]
  const r = separarPedidos(pedidos)
  assert.deepEqual([r.pedidos.map((p) => p.id), r.programados.map((p) => p.id)], [[2, 1, 3], [5, 4]])
})

test('textoEstadoDe: el que recoge el cliente nunca dice "Sin repartidor"', () => {
  const p = { estado: 'PENDIENTE', tipoEntrega: 'RECOGER', listoEn: null }
  assert.equal(textoEstadoDe(p), 'En preparación')
  assert.equal(textoEstadoDe({ ...p, listoEn: '2026-12-14T18:00:00Z' }), 'Listo para recoger')
  assert.equal(textoEstadoDe({ ...p, estado: 'ENTREGADO' }), 'Entregado')
  assert.equal(textoEstadoDe({ estado: 'PENDIENTE', tipoEntrega: 'ENVIO' }), 'Sin repartidor')
  assert.equal(textoEstadoDe({ estado: 'PENDIENTE', apartado: true }), 'Programado')
})

test('fechas especiales: se agregan, se cambian y se quitan', () => {
  const conNavidad = agregarFecha({}, '2026-12-25', null)
  assert.deepEqual(conNavidad, { '2026-12-25': [] })
  const dos = agregarFecha(conNavidad, '2026-12-31', ['09:00', '14:00'])
  assert.deepEqual(Object.values(dos).map(textoRangos), ['Cerrado', 'De 09:00 a 14:00'])
  assert.deepEqual(quitarFecha(dos, '2026-12-31'), conNavidad)
  assert.equal(quitarFecha(conNavidad, '2026-12-25'), null)
  assert.throws(() => agregarFecha({}, '', null), /Elige la fecha/)
  assert.throws(() => agregarFecha({}, '2026-12-25', ['09:00', '']), /hora/)
  assert.throws(() => agregarFecha({}, '2026-12-25', ['09:00', '09:00']), /iguales/)
})
