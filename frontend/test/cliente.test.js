import assert from 'node:assert/strict'
import test from 'node:test'
import { obtenerPedidoCliente } from '../src/cliente.js'

const con = (respuesta) => obtenerPedidoCliente('TOKEN', { fetch: async () => respuesta() })

test('obtenerPedidoCliente: pide sin caché y devuelve el pedido', async () => {
  let peticion
  const fetch = async (url, opciones) => {
    peticion = { url, ...opciones }
    return Response.json({ ok: true, pedido: { id: 1 } })
  }
  assert.deepEqual(await obtenerPedidoCliente('TOKEN', { fetch }), { id: 1 })
  assert.match(peticion.url, /\/api\/cliente\/pedidos\/TOKEN$/)
  assert.equal(peticion.cache, 'no-store')
})

test('obtenerPedidoCliente: null solo si la API dice que el enlace no sirve; lo demás se puede reintentar', async () => {
  assert.equal(await con(() => Response.json({ ok: false }, { status: 404 })), null)
  await assert.rejects(con(() => new Response('<html>', { status: 404 })), { tipo: 'SERVIDOR' })
  await assert.rejects(con(() => new Response('<html>')), { tipo: 'SERVIDOR' })
  await assert.rejects(con(() => { throw new TypeError() }), { tipo: 'RED' })
})
