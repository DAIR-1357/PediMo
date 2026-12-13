// El cliente califica y reporta con foto; el administrador lo ve y responde. Contra el backend real.
// Con PEDIMO_CAPTURAS guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { conServidores, CONTRASENA_ADMIN, crearAdministrador, entrarEn, TELEFONO_ADMIN, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const require = createRequire(import.meta.url)
const { hashSecreto } = require('../../../backend/src/secretos.js')

test('calificar y reportar con foto', { timeout: 120_000 }, (t) =>
  conServidores(t, async (prisma, ayudantes) => {
    const { pedido, repartidor, restaurante } = await ayudantes.crearPedidoEjemplo(prisma, { estado: 'ENTREGADO', asignado: true })
    const ana = await prisma.cliente.create({ data: { nombre: 'Ana', telefono: '7471112233' } })
    await prisma.credencial.create({ data: { rol: 'CLIENTE', clienteId: ana.id, telefonoCliente: ana.telefono, secretoHash: await hashSecreto('clave de ana') } })
    await prisma.pedido.update({
      where: { id: pedido.id },
      data: { origen: 'APP', clienteId: ana.id, destinoLatitud: '17.66', destinoLongitud: '-99.37', entregadoEn: new Date() },
    })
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
      if (process.env.PEDIMO_CAPTURAS) await nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `reportes-${nombre}.png`))
    }
    try {
      const cliente = await abrir()
      await ir(cliente, `#/c/pedido/${pedido.id}`)
      await cliente.esperarTexto(/Crear mi cuenta/)
      await cliente.escribir('form input[type=tel], form input[inputmode=numeric], form input[autocomplete=username]', ana.telefono)
      await cliente.escribir('form input[type=password]', 'clave de ana')
      await cliente.clic('Entrar')
      await cliente.esperarTexto(/¿Cómo te fue\?/)

      await cliente.clic('Enviar calificación')
      await cliente.esperarTexto(/Toca las estrellas/)
      await cliente.evaluar('() => { document.querySelectorAll("[name=negocio]")[4].click(); document.querySelectorAll("[name=entrega]")[3].click() }')
      await cliente.escribir('#comentario', 'Todo bien')
      await cliente.evaluar('() => document.querySelector("form[aria-label=Calificar]").scrollIntoView()')
      await revisar(cliente, 'calificar')
      await cliente.clic('Enviar calificación')
      await cliente.esperarTexto(/Gracias por calificar/)
      const c = await prisma.calificacion.findUnique({ where: { pedidoId: pedido.id } })
      assert.deepEqual([c.negocio, c.entrega, c.comentario, c.restauranteId, c.repartidorId], [5, 4, 'Todo bien', restaurante.id, repartidor.id])

      await cliente.clic('Reportar un problema')
      await cliente.esperarTexto(new RegExp(`Problema con el pedido ${pedido.id}`))
      await cliente.evaluar(`() => {
        const s = document.querySelector('#categoria')
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'LLEGO_MAL')
        s.dispatchEvent(new Event('change', { bubbles: true }))
      }`)
      await cliente.escribir('#descripcion', 'La sopa llegó tirada')
      await cliente.evaluar(`async () => {
        const lienzo = Object.assign(document.createElement('canvas'), { width: 60, height: 40 })
        lienzo.getContext('2d').fillRect(0, 0, 30, 40)
        const datos = new DataTransfer()
        datos.items.add(new File([await new Promise((r) => lienzo.toBlob(r, 'image/png'))], 'sopa.png', { type: 'image/png' }))
        const campo = document.querySelector('#foto-0')
        campo.files = datos.files
        campo.dispatchEvent(new Event('change', { bubbles: true }))
      }`)
      await cliente.esperarTexto(/Quitar foto 1[\s\S]*Foto 2 \(opcional\)/)
      await revisar(cliente, 'reportar')
      await cliente.clic('Enviar reporte')
      await cliente.esperarTexto(/Recibimos tu reporte[\s\S]*Llegó mal o equivocado[\s\S]*con 1 foto/)

      const admin = await abrir()
      await admin.clic('Soy repartidor o negocio')
      await entrarEn(admin, TELEFONO_ADMIN, CONTRASENA_ADMIN)
      await admin.esperarTexto(/Pedidos/)
      await ir(admin, '#/admin/soporte')
      await admin.esperarTexto(/Cliente: Ana[\s\S]*La sopa llegó tirada/)
      await admin.clic('Ver fotos (1)')
      const hasta = Date.now() + 10_000
      while (!(await admin.evaluar('() => (document.querySelector("img.foto")?.naturalWidth ?? 0) > 0'))) assert.ok(Date.now() < hasta, 'No se vio la foto')
      await revisar(admin, 'admin-reporte')
      await admin.escribir('textarea', 'Te devolvemos tu dinero')
      await admin.clic('Marcar resuelto')
      await admin.esperarTexto(/No hay reportes que mostrar/)
      await ir(admin, `#/admin/repartidores/${repartidor.id}`)
      await admin.esperarTexto(/Calificaciones[\s\S]*★ 4\.0 \(1\)/)
      await admin.evaluar('() => document.querySelector("summary").click()')
      await admin.esperarTexto(/Negocio: 5 de 5\. Entrega: 4 de 5\s+Todo bien/)
      await revisar(admin, 'admin-calificaciones')

      await ir(cliente, '#/c/perfil')
      await cliente.clic('Ayuda y mis reportes')
      await cliente.esperarTexto(/Para reportar un problema, abre el pedido[\s\S]*Respuesta: Te devolvemos tu dinero/)
      await revisar(cliente, 'ayuda')
      assert.deepEqual([...cliente.errores, ...admin.errores], [])
    } finally {
      for (const nav of navegadores) await nav.cerrar()
    }
  }))
