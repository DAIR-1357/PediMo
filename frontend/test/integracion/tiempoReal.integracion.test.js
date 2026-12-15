// Integración: los cambios de un pedido se ven sin recargar ni tocar nada, en cada rol.

import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import { diaLocal } from '../../src/cierre.js'
import { conServidores, correoDe, CONTRASENA_ADMIN, crearAdministrador, darPin, entrarConPin, entrarEn, PIN, CORREO_ADMIN, telefonoDe, URL_API, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const TOKEN = 'a'.repeat(43)

test('los cambios se ven sin recargar', (t) =>
  conServidores(t, async (prisma, { crearPedido, crearPedidoEjemplo, CLAVE_PRUEBA }, servidores) => {
    const { restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma)
    await prisma.pedido.update({ where: { id: pedido.id }, data: { dia: new Date(diaLocal(new Date())), tokenCliente: TOKEN } })
    await darPin(prisma, { restauranteId: restaurante.id })
    await darPin(prisma, { repartidorId: repartidor.id })
    await crearAdministrador(prisma)

    const tokens = {}
    /** Otra sesión de la misma cuenta que está abierta en el navegador. */
    async function entrar(rol, id) {
      const r = await fetch(URL_API + '/api/sesion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ correo: correoDe(telefonoDe(rol, id)), secreto: PIN }),
      })
      return (await r.json()).token
    }
    async function enviar(rol, id, ruta, cuerpo = {}) {
      tokens[rol] ??= await entrar(rol, id)
      const r = await fetch(URL_API + ruta, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokens[rol]}` },
        body: JSON.stringify(cuerpo),
      })
      assert.equal(r.status, 200, await r.clone().text())
      return r.json()
    }
    const tomar = (id) => enviar('repartidor', repartidor.id, `/api/repartidor/pedidos/${id}/tomar`)
    async function cambiar(a, extra = {}) {
      const cambio = { idCambio: randomUUID(), pedidoId: pedido.id, a, horaTelefono: new Date().toISOString(), ...extra }
      const { resultados } = await enviar('repartidor', repartidor.id, '/api/repartidor/sincronizar', { cambios: [cambio] })
      assert.equal(resultados[0].resultado, 'APLICADO')
    }

    const navegadores = []
    const abrir = async (hash = '') => {
      const nav = await abrirNavegador()
      navegadores.push(nav)
      await nav.comando('Page.navigate', { url: `${URL_VITE}/${hash}` })
      return nav
    }
    try {
      const negocio = await abrir()
      await entrarConPin(negocio, 'restaurante', restaurante.id)
      await negocio.esperarTexto(/Sin repartidor/)
      const admin = await abrir()
      await entrarEn(admin, CORREO_ADMIN, CONTRASENA_ADMIN)
      await admin.esperarTexto(/Sin repartidor/)
      const cliente = await abrir(`#/pedido/${TOKEN}`)
      await cliente.esperarTexto(/Buscando repartidor/)
      const reparto = await abrir()
      await entrarConPin(reparto, 'repartidor', repartidor.id)
      await reparto.esperarTexto(/Mis pedidos/)
      await reparto.evaluar(`() => { location.hash = '#/disponibles' }`)
      await reparto.esperarTexto(/Tomar pedido 1/)

      await tomar(pedido.id)
      await cliente.esperarTexto(/El repartidor va por tu pedido[\s\S]*Repartidor Prueba/)
      await admin.esperarTexto(/Repartidor: Repartidor Prueba/)
      await reparto.esperarTexto(/No hay pedidos disponibles/)
      await negocio.esperarTexto(/Sin repartidor/, false)

      await negocio.evaluar('(h) => { location.hash = h }', `#/restaurante/pedidos/${pedido.id}`)
      await negocio.esperarTexto(/Cancelar pedido/)
      await cambiar('RECOGIDO')
      await cliente.esperarTexto(/En camino/)
      await negocio.esperarTexto(/Cancelar pedido/, false)

      // Al volver el servidor, las pantallas reconectan solas y se ponen al día.
      await servidores.apagar()
      await prisma.pedido.update({ where: { id: pedido.id }, data: { motivoCancelacion: 'Cambio sin aviso' } })
      await servidores.encender()
      // Vite también se reinició y recarga los cuatro navegadores, módulo por módulo: en un equipo lento pasa de 10 s.
      await negocio.esperarTexto(/Cambio sin aviso/, true, 60_000)
      await cliente.esperarTexto(/En camino/, true, 60_000)
      await admin.esperarTexto(/En camino/i, true, 60_000)

      await cambiar('ENTREGADO', { claveEntrega: CLAVE_PRUEBA })
      await negocio.esperarTexto(/Tu comisión a Pedimo/)
      await cliente.esperarTexto(/Entregado/)
      await cliente.esperarTexto(/Tu clave de entrega/, false)
      await admin.esperarTexto(/Entregado/i)

      // El negocio cancela: el repartidor deja de tenerlo sin esperar el minuto.
      await reparto.evaluar(`() => { location.hash = '#/pedidos' }`)
      const otro = await crearPedido(prisma, { restauranteId: restaurante.id })
      await tomar(otro.id)
      await reparto.esperarTexto(new RegExp(`Pedido ${otro.id}`))
      await enviar('restaurante', restaurante.id, `/api/restaurante/pedidos/${otro.id}/cancelar`, { motivo: 'Sin gas' })
      await reparto.esperarTexto(new RegExp(`Pedido ${otro.id}`), false)

      for (const nav of navegadores) assert.deepEqual(nav.errores, [], 'Errores de JavaScript en la página')
    } finally {
      for (const nav of navegadores) await nav.cerrar()
    }
  }))
