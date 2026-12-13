import assert from 'node:assert/strict'
import test from 'node:test'
import { describirConexion } from '../src/conexion.js'

const texto = (estado) => describirConexion({ enLinea: true, ...estado })?.texto ?? null

test('sin señal se dice cuántos cambios faltan por enviar', () => {
  assert.equal(texto({ enLinea: false }), 'Sin conexión')
  assert.equal(texto({ sinConexion: true, pendientes: 1 }), 'Sin conexión · 1 cambio por enviar')
  assert.equal(texto({ enLinea: false, sincronizando: true, pendientes: 2 }), 'Sin conexión · 2 cambios por enviar')
})

test('al recuperar señal se muestra el avance hasta que termina', () => {
  assert.equal(texto({ sinConexion: true, sincronizando: true, pendientes: 2, avisando: true }), 'Enviando 2 cambios…')
  assert.equal(texto({ sinConexion: true, sincronizando: true, avisando: true }), 'Sincronizando…')
  assert.equal(texto({ avisando: true }), null)
})

test('al corriente no se avisa nada, ni en la sincronización de cada minuto', () => {
  assert.equal(texto({}), null)
  assert.equal(texto({ sincronizando: true }), null)
})

test('con señal y sin poder enviar, como con la sesión vencida, los cambios siguen a la vista', () => {
  assert.equal(texto({ pendientes: 1 }), '1 cambio por enviar')
})
