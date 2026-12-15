// Integración: contacto sin sesión, reportes del repartidor y del negocio, y respuesta del administrador.
// Con PEDIMO_CAPTURAS=<carpeta> guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { conServidores, CONTRASENA_ADMIN, crearAdministrador, darPin, entrarConPin, entrarEn, CORREO_ADMIN, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

test('soporte en el navegador', (t) =>
  conServidores(t, async (prisma, { verificarBase, crearPedidoEjemplo }) => {
    await verificarBase(prisma)
    const { restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: 'ASIGNADO', asignado: true })
    await darPin(prisma, { repartidorId: repartidor.id })
    await darPin(prisma, { restauranteId: restaurante.id })
    await crearAdministrador(prisma)

    const nav = await abrirNavegador()
    const captura = (nombre) => process.env.PEDIMO_CAPTURAS && nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `soporte-${nombre}.png`))
    const ir = (hash) => nav.evaluar('(h) => { location.hash = h }', hash)
    const enlaces = () => nav.evaluar('() => [...document.querySelectorAll("a")].map((a) => a.href)')
    const sinDesborde = async () => assert.ok(await nav.evaluar('() => document.documentElement.scrollWidth <= innerWidth'), 'La página se desborda')
    const elegir = (selector, valor) => nav.evaluar(`(s, v) => {
      const e = document.querySelector(s)
      e.value = v
      e.dispatchEvent(new Event('change', { bubbles: true }))
    }`, selector, valor)
    const salir = async () => {
      await nav.evaluar('() => document.querySelector(".boton-cuenta").click()')
      await nav.clic('Cerrar sesión')
    }
    let seguir = true
    const paso = (nombre, fn) =>
      t.test(nombre, { skip: !seguir && 'falló un paso anterior' }, async () => {
        seguir = false
        await fn()
        seguir = true
      })

    try {
      await paso('1. sin sesión se ve el contacto, también con el registro cerrado', async () => {
        await nav.comando('Page.navigate', { url: `${URL_VITE}/#/entrar` })
        await nav.esperarTexto(/¿Necesitas ayuda\?\s+De 9 a 21 h/)
        const hrefs = await enlaces()
        assert.ok(hrefs.includes('tel:+527479999999'))
        assert.ok(hrefs.some((h) => h.startsWith('https://wa.me/527479999999?')))
        await sinDesborde()
        await captura('entrada')
        await ir('#/registro')
        await nav.esperarTexto(/Registro cerrado[\s\S]*¿Necesitas ayuda\?/)
        await captura('registro-cerrado')
        await ir('#/entrar')
      })

      await paso('2. el repartidor reporta desde su pedido; sin señal conserva lo escrito y el contacto', async () => {
        await entrarConPin(nav, 'repartidor', repartidor.id)
        await nav.esperarTexto(/Fonda Prueba/)
        await ir(`#/pedidos/${pedido.id}`)
        await nav.esperarTexto(/Reportar un problema/)
        await captura('pedido')
        await nav.clic('Reportar un problema')
        await nav.esperarTexto(/No has enviado reportes/)
        assert.deepEqual(await nav.evaluar('() => ["categoria", "pedido"].map((i) => document.getElementById(i).value)'), ['PEDIDO', String(pedido.id)])
        await nav.clic('Enviar reporte')
        await nav.esperarTexto(/Describe el problema/)
        await elegir('#categoria', 'ACCIDENTE')
        await nav.esperarTexto(/llama primero al 911/)
        await sinDesborde()
        await captura('formulario')
        await nav.escribir('#descripcion', 'Se ponchó la llanta')
        await nav.sinSenal(true)
        await nav.clic('Enviar reporte')
        await nav.esperarTexto(/Sin conexión con el servidor/)
        assert.equal(await nav.evaluar('() => document.getElementById("descripcion").value'), 'Se ponchó la llanta')
        assert.ok((await enlaces()).includes('tel:+527479999999'))
        await nav.sinSenal(false)
        await nav.clic('Enviar reporte')
        await nav.esperarTexto(/Recibimos tu reporte 1[\s\S]*Mis reportes[\s\S]*En revisión[\s\S]*Se ponchó la llanta/)
        assert.ok((await enlaces()).some((h) => h.includes(encodeURIComponent('Envié el reporte 1:'))))
        await captura('enviado')
        assert.equal(await prisma.reporteSoporte.count(), 1)
        await salir()
      })

      await paso('3. el negocio reporta desde el menú de su cuenta', async () => {
        await entrarConPin(nav, 'restaurante', restaurante.id)
        await nav.esperarTexto(/Fonda Prueba|Mi cuenta|Actualizar lista/)
        await nav.evaluar('() => document.querySelector(".boton-cuenta").click()')
        await nav.esperarTexto(/Ayuda y soporte/)
        await captura('menu')
        await nav.clic('Ayuda y soporte')
        await nav.esperarTexto(/No has enviado reportes/) // no ve el del repartidor
        await elegir('#categoria', 'COBRO')
        await nav.escribir('#descripcion', 'No entiendo mi corte')
        await nav.clic('Enviar reporte')
        await nav.esperarTexto(/Recibimos tu reporte 2/)
        await salir()
      })

      await paso('4. el administrador resuelve el primero', async () => {
        await entrarEn(nav, CORREO_ADMIN, CONTRASENA_ADMIN)
        await nav.esperarTexto(/Pedidos del día/)
        await ir('#/admin/soporte')
        await nav.esperarTexto(/Reporte 1[\s\S]*Repartidor Prueba[\s\S]*Reporte 2/)
        await sinDesborde()
        await captura('admin')
        await nav.clic('Marcar resuelto')
        await nav.esperarTexto(/Falta la respuesta/)
        await nav.escribir('main textarea', 'Otro repartidor va en camino')
        await nav.clic('Marcar resuelto')
        await nav.esperarTexto(/Se ponchó/, false)
        await nav.clic('Salir')
      })

      await paso('5. el repartidor ve la respuesta', async () => {
        await entrarConPin(nav, 'repartidor', repartidor.id)
        await nav.esperarTexto(/Fonda Prueba/)
        await ir('#/soporte')
        await nav.esperarTexto(/Resuelto[\s\S]*Respuesta: Otro repartidor va en camino/)
        await nav.evaluar('() => window.scrollTo(0, document.body.scrollHeight)')
        await captura('respuesta')
        assert.deepEqual(nav.errores, [])
      })
    } finally {
      await nav.cerrar()
    }
  }, { correos: 'apagado' }))
