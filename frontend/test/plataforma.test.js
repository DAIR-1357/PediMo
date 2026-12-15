// Diferencias entre la web y la app, sin teléfono.

import assert from 'node:assert/strict'
import test from 'node:test'
import { entrarConCorreo, renovar } from '../src/acceso.js'
import { enlaceActivacion } from '../src/admin/activacion.js'
import { consultarPlataforma, esApp, leerEnlaceApp, ubicacionWeb } from '../src/plataforma.js'

const json = (cuerpo) => new Response(JSON.stringify(cuerpo))
const almacenamiento = () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} })

test('solo la app dice su origen, al entrar y al renovar', async () => {
  assert.equal(esApp(), false)
  for (const app of [true, false]) {
    const cuerpos = []
    const fetch = async (url, { body }) => {
      cuerpos.push(JSON.parse(body))
      return json({ ok: true, token: 't'.repeat(43), rol: 'REPARTIDOR', id: 2 })
    }
    const opciones = { fetch, app, almacenamiento: almacenamiento() }
    await entrarConCorreo('ana@prueba.test', '048213', opciones)
    await renovar('repartidor', 2, { secreto: '048213' }, opciones)
    assert.deepEqual(cuerpos.map((c) => c.origen), app ? ['APP', 'APP'] : [undefined, undefined])
  }
})

test('los enlaces que se envían desde la app llevan la dirección pública, no la del teléfono', () => {
  const ubicacion = { origin: 'https://localhost', pathname: '/' }
  const env = { VITE_URL_WEB: 'https://ejemplo.test/' }
  assert.equal(enlaceActivacion('abc', ubicacionWeb({ app: true, env, ubicacion })), 'https://ejemplo.test/#/activar/abc')
  assert.equal(ubicacionWeb({ app: false, env, ubicacion }), ubicacion)
})

test('consultarPlataforma: el límite es de la web y la actualización, de la app', async () => {
  const pedir = (datos, instalada) =>
    consultarPlataforma({ fetch: async () => json({ ok: true, versionMinima: 3, ...datos }), version: async () => instalada })
  const consultar = async (soloApp, instalada) => {
    const { registroAbierto, correoAbierto, googleClienteId, ...resto } = await pedir({ soloApp }, instalada)
    assert.deepEqual([registroAbierto, correoAbierto, googleClienteId], [false, false, null])
    return resto
  }
  const abierto = await pedir({ registroAbierto: true, correoAbierto: true, googleClienteId: 'id' }, null)
  assert.deepEqual([abierto.registroAbierto, abierto.correoAbierto, abierto.googleClienteId], [true, true, 'id'])
  assert.deepEqual(await consultar(true, null), { soloApp: true, actualizar: false })
  assert.deepEqual(await consultar(false, null), { soloApp: false, actualizar: false })
  assert.deepEqual(await consultar(true, 2), { soloApp: false, actualizar: true })
  assert.deepEqual(await consultar(true, 3), { soloApp: false, actualizar: false })
  await assert.rejects(consultarPlataforma({ fetch: async () => json({ ok: false }) }))
})

test('leerEnlaceApp: solo acepta https', () => {
  assert.equal(leerEnlaceApp({ VITE_URL_APP: ' https://ejemplo.test/app ' }), 'https://ejemplo.test/app')
  for (const env of [undefined, {}, { VITE_URL_APP: '' }, { VITE_URL_APP: 'javascript:alert(1)' }]) assert.equal(leerEnlaceApp(env), null)
})
