// Integración: la web del repartidor cuando los pedidos nuevos son solo de la app (PEDIMO_SOLO_APP=si).

import assert from 'node:assert/strict'
import test from 'node:test'
import { conServidores, darPin, entrarConPin, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

test('web limitada del repartidor', (t) =>
  conServidores(t, async (prisma, { verificarBase, crearPedidoEjemplo, crearPedido }) => {
    await verificarBase(prisma)
    const { restaurante, repartidor } = await crearPedidoEjemplo(prisma)
    const asignado = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: 'ASIGNADO' })
    await darPin(prisma, { repartidorId: repartidor.id })

    const nav = await abrirNavegador()
    const ir = (hash) => nav.evaluar('(h) => { location.hash = h }', hash)
    try {
      await nav.comando('Page.navigate', { url: `${URL_VITE}/` })
      await entrarConPin(nav, 'repartidor', repartidor.id)
      await nav.esperarTexto(/Fonda Prueba/)
      await nav.esperarTexto(/Disponibles/, false)
      await nav.esperarTexto(/Estás disponible/, false)

      await ir('#/disponibles')
      await nav.esperarTexto(/se toman desde la app de Pedimo/)
      await nav.esperarTexto(/Tomar pedido/, false)

      await ir(`#/pedidos/${asignado.id}`)
      await nav.clic('Marcar recogido')
      await nav.esperarTexto(/Marcar entregado/)
      let estado
      for (let i = 0; i < 50 && estado !== 'RECOGIDO'; i += 1) {
        ({ estado } = await prisma.pedido.findUnique({ where: { id: asignado.id } }))
        await new Promise((r) => setTimeout(r, 100))
      }
      assert.equal(estado, 'RECOGIDO')
      assert.equal((await prisma.sesion.findFirst()).origen, 'WEB')
    } finally {
      await nav.cerrar()
    }
  }, { soloApp: true }))
