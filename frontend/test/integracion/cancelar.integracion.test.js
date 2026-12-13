// El cliente busca con errores, paga con tarjeta y cancela con cargo un pedido que el negocio ya aceptó. Contra el backend real.
// Con PEDIMO_CAPTURAS guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { conServidores, CONTRASENA_ADMIN, crearAdministrador, darPin, entrarConPin, entrarEn, TELEFONO_ADMIN, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const require = createRequire(import.meta.url)
const { sembrar } = require('../../../backend/prisma/seed.js')
const { hashSecreto } = require('../../../backend/src/secretos.js')

test('buscar con errores y cancelar con cargo', { timeout: 180_000 }, (t) =>
  conServidores(t, async (prisma, ayudantes) => {
    await sembrar(prisma)
    const { pedido, repartidor, restaurante } = await ayudantes.crearPedidoEjemplo(prisma)
    await prisma.pedido.delete({ where: { id: pedido.id } })
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: true, abierto: true, latitud: '17.666', longitud: '-99.38' } })
    await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: 'Hamburguesa', precio: '300.00' } })
    const ana = await prisma.cliente.create({ data: { nombre: 'Ana', telefono: '7471112233' } })
    await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: 'Casa', direccion: 'Calle 5', latitud: 17.6795, longitud: -99.38 } })
    await prisma.credencial.create({ data: { rol: 'CLIENTE', clienteId: ana.id, telefonoCliente: ana.telefono, secretoHash: await hashSecreto('clave de ana') } })
    await darPin(prisma, { restauranteId: restaurante.id })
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
      if (process.env.PEDIMO_CAPTURAS) await nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `cancelar-${nombre}.png`))
    }
    try {
      const cliente = await abrir()
      await cliente.escribir('input[type=search]', 'hamburgesa')
      await cliente.esperarTexto(/Hamburguesa[\s\S]*Fonda Prueba/)
      await revisar(cliente, 'busqueda')

      await ir(cliente, `#/c/negocio/${restaurante.id}`)
      await cliente.clic('Agregar')
      await cliente.clic('Ver carrito')
      await cliente.clic('Continuar')
      await cliente.esperarTexto(/Crear mi cuenta/)
      await cliente.escribir('form input[type=tel], form input[inputmode=numeric], form input[autocomplete=username]', ana.telefono)
      await cliente.escribir('form input[type=password]', 'clave de ana')
      await cliente.clic('Entrar')
      await cliente.esperarTexto(/Tarjeta, ahora/)
      await cliente.evaluar('() => document.querySelectorAll("[name=metodo]")[1].click()')
      await cliente.esperarTexto(/Después pagas 50% de los productos y la cuota de servicio/)
      await cliente.evaluar('() => document.querySelector("#titulo-pago").scrollIntoView()')
      await revisar(cliente, 'confirmar')
      await cliente.clic('Pedir y pagar $335')
      await cliente.clic('Aprobar el pago')
      await cliente.esperarTexto(/Esperando que el negocio acepte/)
      const { id } = await prisma.pedido.findFirst({ orderBy: { id: 'desc' } })

      const negocio = await abrir()
      await entrarConPin(negocio, 'restaurante', restaurante.id)
      await negocio.esperarTexto(/Pedidos/)
      await ir(negocio, `#/restaurante/pedidos/${id}`)
      await negocio.esperarTexto(new RegExp(`Pedido ${id}`))
      await negocio.clic('Aceptar')
      await cliente.esperarTexto(/Cancelar con cargo/)

      // Lo toma un repartidor mientras el cliente lee el cargo: se le vuelve a preguntar con el nuevo.
      await cliente.clic('Cancelar con cargo')
      await cliente.esperarTexto(/Cancelarlo cuesta \$155\.00[\s\S]*Se te devuelven \$180\.00/)
      await prisma.pedido.update({ where: { id }, data: { estado: 'ASIGNADO', repartidorId: repartidor.id } })
      await cliente.clic('Cancelar y pagar $155')
      await cliente.esperarTexto(/Cancelar con cargo/)
      assert.equal((await prisma.pedido.findUnique({ where: { id } })).estado, 'ASIGNADO')
      await cliente.clic('Cancelar con cargo')
      await cliente.esperarTexto(/Cancelarlo cuesta \$185\.00[\s\S]*el repartidor ya va en camino[\s\S]*Se te devuelven \$150\.00/)
      await cliente.evaluar('() => document.querySelector("[aria-label=\'Cancelar con cargo\']").scrollIntoView({ block: "center" })')
      await revisar(cliente, 'cargo')
      await cliente.clic('Cancelar y pagar $185')
      await cliente.esperarTexto(/Cancelado[\s\S]*Pagaste por cancelarlo\s+\$185\.00\s+Se te devuelve\s+\$150\.00[\s\S]*Devolvimos esa parte/)
      await cliente.evaluar('() => document.querySelector("[aria-label=Resumen]").scrollIntoView()')
      await revisar(cliente, 'cancelado')
      assert.equal((await prisma.pago.findUnique({ where: { pedidoId: id } })).montoDevuelto.toFixed(2), '150.00')

      await negocio.esperarTexto(/El cliente lo canceló después de que lo aceptaste[\s\S]*\$150\.00/)
      await negocio.evaluar('() => document.querySelector("article").scrollIntoView({ block: "end" })')
      await revisar(negocio, 'negocio')
      await ir(negocio, '#/restaurante/ventas')
      await negocio.esperarTexto(/Pedimo te paga\s+\$135\.00/)

      const reparto = await abrir()
      await entrarConPin(reparto, 'repartidor', repartidor.id)
      await reparto.esperarTexto(/Disponibles/)
      await ir(reparto, '#/cierre')
      await reparto.clic('Mi saldo')
      await reparto.esperarTexto(new RegExp(`Pedido ${id}\\s+Te pagamos \\$27\\.00`))
      await revisar(reparto, 'repartidor')

      const admin = await abrir()
      await entrarEn(admin, TELEFONO_ADMIN, CONTRASENA_ADMIN)
      await admin.esperarTexto(/Pedidos/)
      await ir(admin, '#/admin/pedidos')
      await admin.esperarTexto(/pagó un cargo[\s\S]*Pagó \$185\.00 por cancelar\. Se le devuelven \$150\.00/)
      await revisar(admin, 'admin')
      assert.deepEqual(navegadores.flatMap((n) => n.errores).filter((e) => !/409/.test(e)), [])
    } finally {
      for (const nav of navegadores) await nav.cerrar()
    }
  }, { pagos: 'simulado' }))
