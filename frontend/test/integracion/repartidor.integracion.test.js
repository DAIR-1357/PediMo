// Un repartidor acepta en automático, confirma, espera al cliente, pide ayuda y revisa su dinero, la demanda y el seguro.
// Contra el backend real. Con PEDIMO_CAPTURAS guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { conServidores, CONTRASENA_ADMIN, crearAdministrador, darPin, entrarConPin, entrarEn, TELEFONO_ADMIN, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const require = createRequire(import.meta.url)
const { sembrar } = require('../../../backend/prisma/seed.js')

test('recorrido del repartidor', { timeout: 180_000 }, (t) =>
  conServidores(t, async (prisma, ayudantes) => {
    await sembrar(prisma)
    const { pedido: { id }, repartidor, restaurante } = await ayudantes.crearPedidoEjemplo(prisma)
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { latitud: '17.666', longitud: '-99.38' } })
    await prisma.pedido.update({ where: { id }, data: { dia: new Date(new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })) } })
    const ahora = Date.now()
    // Entregados en otras semanas: dan las horas de la demanda.
    for (let i = 0; i < 36; i++) {
      const p = await ayudantes.crearPedido(prisma, { restauranteId: restaurante.id, estado: 'CANCELADO' })
      await prisma.pedido.update({ where: { id: p.id }, data: { creadoEn: new Date(ahora - 7 * 86_400_000 - (i % 8) * (i % 3) * 3_600_000) } })
    }
    await darPin(prisma, { repartidorId: repartidor.id })
    await crearAdministrador(prisma)

    const navegadores = []
    const abrir = async () => {
      const nav = await abrirNavegador()
      navegadores.push(nav)
      await nav.comando('Page.navigate', { url: `${URL_VITE}/` })
      await nav.esperarTexto(/Soy repartidor o negocio/)
      return nav
    }
    const ir = (nav, hash) => nav.evaluar('(h) => { location.hash = h }', hash)
    const revisar = async (nav, nombre) => {
      assert.equal(await nav.evaluar('() => document.documentElement.scrollWidth <= innerWidth'), true, `${nombre} se desborda`)
      if (!process.env.PEDIMO_CAPTURAS) return
      const alto = await nav.evaluar('() => document.documentElement.scrollHeight')
      await nav.comando('Emulation.setDeviceMetricsOverride', { width: 390, height: Math.max(780, alto), deviceScaleFactor: 1, mobile: true })
      await new Promise((r) => setTimeout(r, 700)) // los mosaicos del mapa
      await nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `repartidor-${nombre}.png`))
      await nav.comando('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1, mobile: true })
    }
    try {
      const admin = await abrir()
      await entrarEn(admin, TELEFONO_ADMIN, CONTRASENA_ADMIN)
      await admin.esperarTexto(/Pedidos/)
      await ir(admin, '#/admin/reglas')
      await admin.clic('Agregar seguro')
      const campo = (nombre) => `[aria-label="Seguro de accidentes"] [name=${nombre}]`
      await admin.escribir(campo('aseguradora'), 'Seguros Prueba')
      await admin.escribir(campo('poliza'), 'AP-100')
      await admin.escribir(campo('telefono'), '7471234567')
      await admin.fijarValor(campo('venceEn'), '2099-12-31')
      await admin.escribir(campo('pasos'), 'Llama y da tu número de póliza.')
      await revisar(admin, 'admin-reglas')
      await admin.clic('Guardar seguro')
      await admin.esperarTexto(/Cambiar seguro/)

      const nav = await abrir()
      await entrarConPin(nav, 'repartidor', repartidor.id)
      await nav.clic('Disponibles')
      await nav.esperarTexto(new RegExp(`Tomar pedido ${id}`))
      await nav.clic('Ver dónde y cuándo')
      await nav.esperarTexto(/Fonda Prueba\s+Con pedidos[\s\S]*Según los pedidos de las últimas 4 semanas/)
      await revisar(nav, 'demanda')

      await nav.evaluar('() => document.querySelector("[aria-label=Disponibilidad] input").click()')
      await nav.esperarTexto(new RegExp(`Tomar pedido ${id}`), false)
      await nav.esperarTexto(new RegExp(`Te asignamos el pedido ${id}`))
      await nav.clic('Pedidos')
      await nav.esperarTexto(/confirma antes de las/)
      await revisar(nav, 'asignado')
      await nav.clic(`Pedido ${id}`)
      await nav.esperarTexto(/Confirma en [12]:\d\d/)
      await revisar(nav, 'confirmar')
      await nav.clic('Voy por él')
      await nav.clic('Marcar recogido')
      await nav.esperarTexto(/Clave de entrega/)
      assert.equal((await prisma.pedido.findUnique({ where: { id } })).confirmarAntesDe, null)

      await nav.clic('El cliente no sale')
      await nav.esperarTexto(/Espera al cliente\s+(9:\d\d|10:00)/)
      await revisar(nav, 'espera')
      await nav.clic('Emergencia')
      await nav.clic('Solo avisar a Pedimo')
      await nav.esperarTexto(/Pedimo ya recibió tu aviso/)
      await revisar(nav, 'emergencia')
      await admin.esperarTexto(/emergencia/i)
      await revisar(admin, 'admin-emergencia')

      await nav.escribir('#clave-entrega', ayudantes.CLAVE_PRUEBA)
      await nav.clic('Marcar entregado')
      await nav.esperarTexto(/No tienes pedidos asignados/)
      await nav.esperarTexto(/por enviar/, false)
      await ir(nav, '#/cierre')
      await nav.clic('Semana')
      await nav.esperarTexto(/Ganaste\s+\$27\.00/)
      await revisar(nav, 'semana')
      await nav.clic('Mi saldo')
      await nav.esperarTexto(/Te falta entregar\s+\$3\.00/) // su parte del envío; la comisión la paga el negocio en su corte
      await revisar(nav, 'saldo')
      await nav.clic('Cuenta')
      await nav.esperarTexto(/AP-100[\s\S]*Llamar a la aseguradora/)
      await revisar(nav, 'perfil')
      assert.deepEqual(navegadores.flatMap((n) => n.errores), [])
    } finally {
      for (const nav of navegadores) await nav.cerrar()
    }
  }))
