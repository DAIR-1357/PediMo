// Recorrido completo del repartidor con el build de producción y su service worker, contra el backend real.
// "Sin señal" es doble: el navegador en offline y los dos servidores apagados.

import assert from 'node:assert/strict'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { diaLocal } from '../../src/cierre.js'
import { conServidores, darPin, entrarConPin, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

test('recorrido del repartidor con el build', (t) =>
  conServidores(t, async (prisma, ayudantes, servidores) => {
    const { crearPedidoEjemplo, crearPedido, CLAVE_PRUEBA } = ayudantes
    const dia = diaLocal(new Date())
    const { restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: 'ASIGNADO', asignado: true })
    await prisma.repartidor.update({ where: { id: repartidor.id }, data: { capitalMaximo: '2000.00' } }) // alcanza para dos pedidos
    const disponible = await crearPedido(prisma, { restauranteId: restaurante.id, dia })
    await darPin(prisma, { repartidorId: repartidor.id })
    const estadoEnServidor = async ({ id }) => (await prisma.pedido.findUnique({ where: { id } })).estado

    const nav = await abrirNavegador()
    const captura = (nombre) => process.env.PEDIMO_CAPTURAS && nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `${nombre}.png`))
    let seguir = true
    /** Cada paso depende del anterior: si uno falla, los siguientes no se dan por verificados. */
    const paso = (nombre, fn) =>
      t.test(nombre, { skip: !seguir && 'falló un paso anterior' }, async () => {
        seguir = false
        await fn()
        seguir = true
      })

    try {
      await paso('1. carga los pedidos con señal', async () => {
        await nav.comando('Page.navigate', { url: `${URL_VITE}/` })
        await entrarConPin(nav, 'repartidor', repartidor.id)
        await nav.esperarTexto(/Última sincronización[\s\S]*Pedido 1/)
      })
      await paso('2. toma un pedido disponible', async () => {
        await nav.clic('Disponibles')
        await nav.esperarTexto(/Tomar pedido 2/)
        await nav.clic('Tomar pedido 2')
        await nav.esperarTexto(/Mis pedidos[\s\S]*Pedido 2/)
        assert.equal(await estadoEnServidor(disponible), 'ASIGNADO')
      })
      await paso('3. lo recoge', async () => {
        await nav.clic('Pedido 2')
        await nav.esperarTexto(/Marcar recogido/)
        await nav.clic('Marcar recogido')
        await nav.esperarTexto(/Clave de entrega/)
        await nav.esperarTexto(/por enviar/, false)
        assert.equal(await estadoEnServidor(disponible), 'RECOGIDO')
      })
      await paso('4. lo entrega con la clave', async () => {
        await nav.escribir('#clave-entrega', CLAVE_PRUEBA)
        await nav.clic('Marcar entregado')
        await nav.esperarTexto(/Mis pedidos/)
        await nav.esperarTexto(/Pedido 2/, false)
        assert.equal(await estadoEnServidor(disponible), 'ENTREGADO')
      })
      await paso('5. ve el cierre de hoy', async () => {
        await nav.clic('Cierre')
        await nav.esperarTexto(/1 pedido entregado\s+Efectivo a entregar\s+\$3\.00\s+Tus ganancias\s+\$27\.00\s+Total cobrado a clientes\s+\$330\.00/)
      })
      await paso('6. el service worker guardó la app y nada de /api', async () => {
        const guardado = await nav.evaluar(`async () => {
          await navigator.serviceWorker.ready
          const rutas = []
          for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) rutas.push(new URL(r.url).pathname)
          return rutas
        }`)
        assert.ok(guardado.includes('/'))
        assert.ok(guardado.some((r) => /^\/assets\/.*\.js$/.test(r)) && guardado.some((r) => /^\/assets\/.*\.css$/.test(r)), guardado.join())
        assert.deepEqual(guardado.filter((r) => r.startsWith('/api')), [])
      })
      await paso('7. sin señal, recarga: la app abre y muestra los pedidos guardados', async () => {
        await nav.sinSenal(true)
        await servidores.apagar()
        // Marca que se pierde al recargar: demuestra que la página sí se volvió a abrir.
        await nav.evaluar(`() => { window.antesDeRecargar = true; location.hash = '#/pedidos' }`)
        await nav.comando('Page.reload')
        const limite = Date.now() + 5000
        while (Date.now() < limite && (await nav.evaluar('() => window.antesDeRecargar === true').catch(() => true)));
        assert.equal(await nav.evaluar('() => window.antesDeRecargar === undefined'), true)
        await nav.esperarTexto(/Sin conexión[\s\S]*Última sincronización[\s\S]*Pedido 1/)
        await captura('recarga-sin-senal')
      })
      await paso('8. sin señal, recoge y entrega; la cola sobrevive otra recarga', async () => {
        await nav.clic('Pedido 1')
        await nav.esperarTexto(/Marcar recogido/)
        await nav.clic('Marcar recogido')
        await nav.esperarTexto(/Clave de entrega/)
        await nav.escribir('#clave-entrega', CLAVE_PRUEBA)
        await nav.clic('Marcar entregado')
        await nav.esperarTexto(/2 cambios por enviar/)
        await nav.comando('Page.reload')
        await nav.esperarTexto(/2 cambios por enviar[\s\S]*Entregado, por enviar/)
        assert.equal(await estadoEnServidor(pedido), 'ASIGNADO')
      })
      await paso('9. al reconectar, la cola se envía sola', async () => {
        await servidores.encender()
        await nav.sinSenal(false)
        await nav.esperarTexto(/No tienes pedidos asignados/)
        await nav.esperarTexto(/por enviar|Sin conexión/, false) // cada consulta se repite por su lado
        assert.equal(await estadoEnServidor(pedido), 'ENTREGADO')
        assert.equal(await prisma.cambioSincronizado.count({ where: { pedidoId: pedido.id, resultado: 'APLICADO' } }), 2)
      })
      assert.deepEqual(nav.errores, [], 'Errores de JavaScript en la página')
    } finally {
      await nav.cerrar()
    }
  }, { produccion: true }))
