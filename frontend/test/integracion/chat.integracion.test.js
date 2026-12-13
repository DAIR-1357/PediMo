// El cliente y su repartidor se escriben desde sus pantallas, y el administrador lee el chat de un pedido reportado.
// Contra el backend real. Con PEDIMO_CAPTURAS guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { conServidores, CONTRASENA_ADMIN, crearAdministrador, darPin, entrarConPin, entrarEn, TELEFONO_ADMIN, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const require = createRequire(import.meta.url)
const { hashSecreto } = require('../../../backend/src/secretos.js')

test('chat entre el cliente y el repartidor', { timeout: 150_000 }, (t) =>
  conServidores(t, async (prisma, ayudantes) => {
    const { pedido, repartidor } = await ayudantes.crearPedidoEjemplo(prisma, { estado: 'ASIGNADO', asignado: true })
    const ana = await prisma.cliente.create({ data: { nombre: 'Ana', telefono: '7471112233' } })
    await prisma.credencial.create({ data: { rol: 'CLIENTE', clienteId: ana.id, telefonoCliente: ana.telefono, secretoHash: await hashSecreto('clave de ana') } })
    await prisma.pedido.update({ where: { id: pedido.id }, data: { origen: 'APP', claveEntrega: '0482', clienteId: ana.id, destinoLatitud: '17.66', destinoLongitud: '-99.37' } })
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
      if (process.env.PEDIMO_CAPTURAS) {
        await nav.evaluar('() => document.querySelector(".chat-ventana")?.closest(".tarjeta").scrollIntoView()')
        await nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `chat-${nombre}.png`))
      }
    }
    try {
      const cliente = await abrir()
      await ir(cliente, `#/c/pedido/${pedido.id}`)
      await cliente.esperarTexto(/Crear mi cuenta/)
      await cliente.escribir('form input[type=tel], form input[inputmode=numeric], form input[autocomplete=username]', ana.telefono)
      await cliente.escribir('form input[type=password]', 'clave de ana')
      await cliente.clic('Entrar')
      await cliente.clic('Escribir a tu repartidor')
      await cliente.esperarTexto(/No escribas aquí tu clave de entrega/)

      const reparto = await abrir()
      await entrarConPin(reparto, 'repartidor', repartidor.id)
      await reparto.esperarTexto(/Mis pedidos/)

      // Llega a la lista del repartidor sin recargar.
      await cliente.escribir('textarea', 'Es la casa de la puerta azul')
      await cliente.clic('Enviar mensaje')
      await cliente.esperarTexto(/Es la casa de la puerta azul/)
      await reparto.esperarTexto(/1 mensaje nuevo del cliente/)
      await ir(reparto, `#/pedidos/${pedido.id}`)
      await reparto.esperarTexto(/Tienes 1 mensaje nuevo/)
      await reparto.clic('Escribir al cliente')
      await reparto.esperarTexto(/Es la casa de la puerta azul/)
      await cliente.esperarTexto(/Visto/)

      // Sin señal no se pierde lo escrito, y al reintentar llega una sola vez.
      await reparto.escribir('textarea', 'Voy saliendo del negocio')
      await reparto.sinSenal(true)
      await reparto.clic('Enviar mensaje')
      await reparto.esperarTexto(/Tu mensaje sigue aquí/)
      await reparto.sinSenal(false)
      assert.equal(await reparto.evaluar('() => document.querySelector("textarea").value'), 'Voy saliendo del negocio')
      await reparto.clic('Enviar mensaje')
      await cliente.esperarTexto(/Voy saliendo del negocio/)
      assert.equal(await prisma.mensajeChat.count(), 2)

      await cliente.escribir('textarea', 'Mi clave es 0482')
      await cliente.clic('Enviar mensaje')
      await cliente.esperarTexto(/Dásela al repartidor cuando tengas/)
      assert.equal(await prisma.mensajeChat.count(), 2)
      await revisar(cliente, 'cliente')
      await revisar(reparto, 'repartidor')

      await prisma.reporteSoporte.create({ data: { idRegistro: 'r', categoria: 'OTRO', descripcion: 'Tardó mucho', clienteId: ana.id, pedidoId: pedido.id } })
      const admin = await abrir()
      await admin.clic('Soy repartidor o negocio')
      await entrarEn(admin, TELEFONO_ADMIN, CONTRASENA_ADMIN)
      await admin.esperarTexto(/Pedidos/)
      await ir(admin, '#/admin/soporte')
      await admin.clic('Ver chat del pedido')
      await admin.esperarTexto(/puerta azul[\s\S]*Voy saliendo del negocio/)
      await revisar(admin, 'admin')

      // Al terminar el pedido, el chat desaparece.
      await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: 'CANCELADO', motivoCancelacion: 'Prueba' } })
      await cliente.evaluar('() => { window.dispatchEvent(new Event("pedimo:pedidos")) }')
      await cliente.esperarTexto(/Cerrar chat/, false)
      assert.deepEqual([...cliente.errores, ...admin.errores], [])
    } finally {
      for (const nav of navegadores) await nav.cerrar()
    }
  }))
