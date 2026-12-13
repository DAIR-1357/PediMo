import assert from 'node:assert/strict'
import test from 'node:test'
import { alternarOpcion, detallarOpciones, grupoIncompleto, sumarExtras, textoOpciones, textoRegla } from '../src/opciones.js'
import { grupoNuevo, paraEditar, prepararGrupos } from '../src/restaurante/opciones.js'

const opcion = (id, nombre, precioExtraCentavos = 0) => ({ id, nombre, precioExtraCentavos })
const TAMANO = { id: 1, nombre: 'Tamaño', minimo: 1, maximo: 1, opciones: [opcion(1, 'Chica'), opcion(2, 'Grande', 4000)] }
const EXTRAS = { id: 2, nombre: 'Extras', minimo: 0, maximo: 2, opciones: [opcion(3, 'Queso', 1050), opcion(4, 'Piña'), opcion(5, 'Salsa')] }
const SALSA = { id: 3, nombre: 'Salsa', minimo: 0, maximo: 1, opciones: [opcion(6, 'Roja'), opcion(7, 'Verde')] }

test('elegir: una sola se cambia, varias se detienen en el máximo y la opcional se quita', () => {
  assert.deepEqual(alternarOpcion(TAMANO, [1, 3], 2), [3, 2])
  assert.deepEqual(alternarOpcion(TAMANO, [2], 2), [2])
  assert.deepEqual(alternarOpcion(EXTRAS, [3, 4], 5), [3, 4])
  assert.deepEqual(alternarOpcion(EXTRAS, [3, 4], 3), [4])
  assert.deepEqual(alternarOpcion(SALSA, [6], 7), [7])
  assert.deepEqual(alternarOpcion(SALSA, [6], 6), [])
})

test('completo, precio y textos', () => {
  const grupos = [TAMANO, EXTRAS]
  assert.equal(grupoIncompleto(grupos, [3]), 'Tamaño')
  assert.equal(grupoIncompleto(grupos, [1]), null)
  const elegidas = detallarOpciones(grupos, [4, 3, 2])
  assert.equal(sumarExtras(elegidas), 5050)
  assert.equal(textoOpciones(elegidas), 'Tamaño: Grande · Extras: Queso, Piña')
  assert.equal(textoOpciones(undefined), '')
  assert.deepEqual([TAMANO, EXTRAS, { minimo: 1, maximo: 3 }].map(textoRegla), ['Elige 1', 'Opcional, hasta 2', 'Elige de 1 a 3'])
})

test('el negocio: lo guardado se edita y se manda igual; los renglones vacíos se ignoran', () => {
  assert.deepEqual(prepararGrupos(paraEditar([TAMANO, EXTRAS])), [TAMANO, EXTRAS])
  const nuevo = grupoNuevo()
  nuevo.opciones[0] = { ...nuevo.opciones[0], nombre: ' Agua ', precio: '5.50' }
  assert.deepEqual(prepararGrupos([{ ...nuevo, nombre: 'Bebida' }]), [
    { nombre: 'Bebida', minimo: 1, maximo: 1, opciones: [{ nombre: 'Agua', precioExtraCentavos: 550 }] },
  ])
})

test('el negocio: dice qué falta', () => {
  const [base] = paraEditar([TAMANO])
  const casos = [
    [{ nombre: ' ' }, /nombre de cada grupo/],
    [{ opciones: [] }, /al menos una opción/],
    [{ maximo: '3' }, /máximo debe ser de 1 a 2/],
    [{ minimo: '2' }, /mínimo no puede/],
    [{ minimo: 'x' }, /cuántas opciones/],
    [{ opciones: [{ nombre: '', precio: '5' }] }, /Falta el nombre/],
    [{ opciones: [{ nombre: 'A', precio: '-5' }] }, /precio extra de A/],
  ]
  for (const [cambio, mensaje] of casos) assert.throws(() => prepararGrupos([{ ...base, ...cambio }]), mensaje)
})
