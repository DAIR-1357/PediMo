// Integración: funciones del negocio en Edge contra el backend real en pedimo_test: pausa, fechas, equipo, análisis,
// opiniones, facturas, descargas y ticket. Con PEDIMO_CAPTURAS=<carpeta> guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { conServidores, darPin, entrarConPin, entrarEn, URL_API, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const DIA = '2026-11-25'
const SEMANA = '2026-11-23'

/** Las pestañas nuevas no se controlan desde aquí: se guarda a dónde iban. */
const GUARDAR_PESTANAS = `() => {
  window.abiertas = []
  window.open = () => {
    const location = {}
    Object.defineProperty(location, 'href', { set: (url) => window.abiertas.push(url) })
    return { location, close() {} }
  }
}`

test('funciones del negocio en el navegador', (t) =>
  conServidores(t, async (prisma, ayudantes) => {
    const { crearPedidoEjemplo, crearPedido, autorizar } = ayudantes
    const nav = await abrirNavegador()
    const captura = async (nombre) => {
      if (!process.env.PEDIMO_CAPTURAS) return
      await nav.comando('Emulation.setDeviceMetricsOverride', { width: 390, height: 1500, deviceScaleFactor: 1, mobile: true })
      await nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `negocio-${nombre}.png`))
    }
    const ir = (ruta) => nav.evaluar('(r) => { window.location.hash = r }', `#/restaurante/${ruta}`)
    const elegir = (selector, valor) =>
      nav.evaluar(`(s, v) => {
        const e = document.querySelector(s)
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e), 'value').set.call(e, v)
        e.dispatchEvent(new Event('change', { bubbles: true }))
      }`, selector, valor)
    async function pestana() {
      const limite = Date.now() + 10_000
      while (Date.now() < limite) {
        const url = await nav.evaluar('() => window.abiertas.shift() ?? null')
        if (url) return (await fetch(url)).text()
      }
      throw new Error('No se abrió el archivo')
    }

    try {
      const { restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: 'ENTREGADO', asignado: true })
      const producto = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: 'Pozole', precio: '150.00' } })
      await prisma.pedido.update({ where: { id: pedido.id }, data: { productos: { create: { productoId: producto.id, cantidad: 2, precioUnitario: '150.00' } } } })
      const opinion = { restauranteId: restaurante.id, negocio: 5 }
      await prisma.calificacion.create({ data: { ...opinion, pedidoId: pedido.id, comentario: 'Muy rico el pozole', comentarioVisible: true } })
      for (let i = 0; i < 4; i++) {
        const { id } = await crearPedido(prisma, { restauranteId: restaurante.id, estado: 'ENTREGADO' })
        await prisma.calificacion.create({ data: { ...opinion, pedidoId: id } })
      }
      const enCurso = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: 'ASIGNADO' })
      await prisma.pedido.update({ where: { id: enCurso.id }, data: { codigoRecogida: 'K47', productos: { create: { productoId: producto.id, cantidad: 1, precioUnitario: '150.00' } } } })
      await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: true, abierto: true, latitud: '17.5612', longitud: '-99.3' } })
      await darPin(prisma, { restauranteId: restaurante.id })
      const admin = { 'Content-Type': 'application/json', ...(await autorizar(prisma, 'ADMINISTRADOR')) }
      const comoAdmin = (ruta, cuerpo) => fetch(`${URL_API}/api/admin${ruta}`, { method: 'POST', headers: admin, body: JSON.stringify(cuerpo) })
      assert.equal((await comoAdmin('/cortes', { restauranteId: restaurante.id, semana: SEMANA })).status, 201)

      await nav.comando('Page.navigate', { url: URL_VITE })
      await nav.esperarTexto(/Soy repartidor o negocio/)
      await entrarConPin(nav, 'restaurante', restaurante.id)
      await nav.esperarTexto(/Pedidos del día/)
      await nav.evaluar(GUARDAR_PESTANAS)

      // Pausa y se reanuda.
      await ir('tienda')
      await nav.esperarTexto(/fechas especiales/)
      await captura('tienda')
      await nav.clic('Pausar por un rato')
      await nav.clic('30 min')
      await nav.esperarTexto(/Terminar la pausa/)
      assert.ok((await prisma.restaurante.findUnique({ where: { id: restaurante.id } })).pausadoHasta > new Date())
      await captura('pausada')

      // Pedido con repartidor en camino: su código y el ticket.
      await ir(`pedidos/${enCurso.id}`)
      await nav.esperarTexto(/K47/)
      await elegir('#ancho-ticket', '80')
      await nav.clic('Imprimir ticket')
      assert.match(await pestana(), /width: 80mm[\s\S]*1 × Pozole/)
      await captura('pedido')

      // Ventas: corte en PDF y pedidos en CSV.
      await ir('ventas')
      await nav.esperarTexto(/Descargar pedidos/)
      await nav.fijarValor('#dia-ventas', DIA)
      await nav.clic('Descargar corte en PDF')
      assert.match(await pestana(), /^%PDF-/)
      await nav.clic('Descargar pedidos')
      assert.match(await pestana(), /Pozole|Entregado,300\.00,300\.00,30\.00,270\.00/)
      await captura('ventas')

      await nav.clic('Cómo va tu negocio')
      await nav.esperarTexto(/Semana del/)
      await nav.fijarValor('#dia-analisis', DIA)
      await nav.esperarTexto(/2 × Pozole/)
      await captura('analisis')

      await ir('opiniones')
      await nav.esperarTexto(/Muy rico el pozole/)
      await captura('opiniones')

      // Factura: datos, solicitud y descarga cuando el administrador la sube.
      await ir('facturas')
      await nav.esperarTexto(/Guarda tus datos fiscales/)
      await nav.escribir('#rfc', 'gome850101ab1')
      await nav.escribir('#razon-social', 'Ana Gómez')
      await elegir('#regimen', '612')
      await nav.escribir('#codigo-postal', '41000')
      await nav.clic('Guardar datos')
      await nav.esperarTexto(/GOME850101AB1/)
      await nav.clic('Pedir factura')
      await nav.esperarTexto(/En proceso/)
      await captura('facturas')
      const factura = await prisma.factura.findFirst()
      const b64 = (texto) => btoa(texto)
      assert.equal((await comoAdmin(`/facturas/${factura.id}`, { pdf: b64('%PDF-1.4 x'), xml: b64('<Comprobante a="1"/>') })).status, 200)
      await ir('ventas')
      await nav.esperarTexto(/Descargar pedidos/)
      await ir('facturas')
      await nav.clic('Descargar XML')
      assert.equal(await pestana(), '<Comprobante a="1"/>')

      // Empleado: el dueño lo da de alta, crea su contraseña y entra sin ver el dinero.
      await ir('equipo')
      await nav.clic('Agregar empleado')
      await nav.esperarTexto(/Nuevo empleado/)
      await nav.escribir('#alta-nombre', 'Luis')
      await nav.escribir('#alta-telefono', '7471234567')
      await nav.clic('Crear cuenta')
      await nav.esperarTexto(/WhatsApp[\s\S]*Luis/)
      await captura('equipo')
      const enlace = await nav.evaluar('() => decodeURIComponent([...document.querySelectorAll("a")].find((a) => a.href.includes("activar")).href)')
      const [, token] = /#\/activar\/([\w-]+)/.exec(enlace)
      const activado = await fetch(`${URL_API}/api/sesion/activar`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, registro: await ayudantes.correoVerificado(prisma, 'luis@prueba.test'), contrasena: 'contraseña de Luis' }),
      })
      assert.equal(activado.status, 200)
      await nav.evaluar(`() => document.querySelector('.boton-cuenta').click()`)
      await nav.clic('Cerrar sesión')
      await entrarEn(nav, 'luis@prueba.test', 'contraseña de Luis')
      const texto = await nav.esperarTexto(/Pedidos del día/)
      assert.doesNotMatch(texto, /Ventas|Reclamos/)
      await ir(`pedidos/${enCurso.id}`)
      assert.doesNotMatch(await nav.esperarTexto(/K47/), /comisión/i)
      await ir('facturas')
      await nav.esperarTexto(/solo para el dueño/)
      await captura('empleado')
      assert.deepEqual(nav.errores, [])
    } finally {
      await nav.cerrar()
    }
  }))
