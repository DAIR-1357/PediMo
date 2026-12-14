// Un cliente reporta un pedido, el administrador le devuelve dinero, lo usa en otro pedido y el negocio lo ve en su corte. Contra el backend real.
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

test('reembolso, saldo, reglas de dinero y corte', { timeout: 180_000 }, (t) =>
  conServidores(t, async (prisma, ayudantes) => {
    // Las reglas no se limpian entre pruebas: se empieza y se termina con las de siempre.
    const restaurarReglas = async () => {
      await prisma.parametros.deleteMany()
      await sembrar(prisma)
    }
    await restaurarReglas()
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
    const ver = (nav, selector) => nav.evaluar('(s) => document.querySelector(s).scrollIntoView({ block: "center" })', selector)
    const revisar = async (nav, nombre) => {
      assert.equal(await nav.evaluar('() => document.documentElement.scrollWidth <= innerWidth'), true, `${nombre} se desborda`)
      if (process.env.PEDIMO_CAPTURAS) await nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `dinero-${nombre}.png`))
    }
    const llenarCarrito = async (cliente) => {
      await ir(cliente, `#/c/negocio/${restaurante.id}`)
      await cliente.clic('Agregar')
      await cliente.clic('Ver carrito')
      await cliente.clic('Continuar')
    }
    const ultimo = () => prisma.pedido.findFirst({ orderBy: { id: 'desc' } })
    const entregar = (id) => prisma.pedido.update({ where: { id }, data: { estado: 'ENTREGADO', repartidorId: repartidor.id, aceptadoEn: new Date() } })

    try {
      // Primer pedido, sin saldo: no se le ofrece.
      const cliente = await abrir()
      await llenarCarrito(cliente)
      await cliente.esperarTexto(/Crear mi cuenta/)
      await cliente.escribir('form input[type=tel], form input[inputmode=numeric], form input[autocomplete=username]', ana.telefono)
      await cliente.escribir('form input[type=password]', 'clave de ana')
      await cliente.clic('Entrar')
      await cliente.esperarTexto(/Total\s+\$335\.00/)
      await cliente.esperarTexto(/Tu saldo a favor/, false)
      await cliente.clic('Pedir $335')
      await cliente.esperarTexto(/Esperando que el negocio acepte/)
      const primero = await ultimo()
      await entregar(primero.id)
      await prisma.reporteSoporte.create({ data: { clienteId: ana.id, pedidoId: primero.id, categoria: 'FALTA_PRODUCTO', descripcion: 'Faltó el refresco', idRegistro: 'r-1' } })

      const admin = await abrir()
      await entrarEn(admin, TELEFONO_ADMIN, CONTRASENA_ADMIN)
      await admin.esperarTexto(/Pedidos/)
      await ir(admin, '#/admin/soporte')
      await admin.esperarTexto(/Faltó el refresco[\s\S]*Devolverle dinero[\s\S]*Hasta \$330\.00/)
      await admin.escribir('main textarea', 'Te devolvemos el refresco')
      await admin.escribir('input[name=monto]', '400')
      await admin.clic('Marcar resuelto')
      await admin.esperarTexto(/Elige quién paga el reembolso/)
      await admin.evaluar('() => document.querySelector("input[value=NEGOCIO]").click()')
      await admin.clic('Marcar resuelto')
      await admin.esperarTexto(/Lo más que se puede devolver es \$330\.00/)
      await ver(admin, 'input[name=monto]')
      await revisar(admin, 'soporte')
      await admin.escribir('input[name=monto]', '50')
      await admin.clic('Marcar resuelto')
      await admin.esperarTexto(/Se le devuelven \$50\.00 al cliente\. Se le cobran al negocio en su corte/)
      await ver(admin, 'input[name=monto]')
      await revisar(admin, 'soporte-confirmar')
      assert.equal(await prisma.reembolso.count(), 0, 'no se mueve dinero sin confirmar')
      await admin.clic('Devolver $50')
      await admin.esperarTexto(/Faltó el refresco/, false)
      await admin.evaluar(`() => {
        const s = document.querySelector('#filtro-soporte')
        s.value = 'RESUELTO'
        s.dispatchEvent(new Event('change', { bubbles: true }))
      }`)
      await admin.esperarTexto(/Se le devolvieron \$50\.00: \$50\.00 a su saldo[\s\S]*Lo paga: El negocio/)

      // El cliente lo ve y lo usa.
      await ir(cliente, '#/c/soporte')
      await cliente.esperarTexto(/Te devolvimos \$50\.00: \$50\.00 a tu saldo/)
      await ir(cliente, '#/c/perfil')
      await cliente.esperarTexto(/Tu saldo a favor\s+\$50\.00/)
      await revisar(cliente, 'perfil')
      await llenarCarrito(cliente)
      await cliente.esperarTexto(/Total\s+\$335\.00\s+Saldo a favor usado\s+-\$50\.00\s+Pagas\s+\$285\.00/)
      await ver(cliente, '[name=saldo]')
      await revisar(cliente, 'confirmar')
      await cliente.evaluar('() => document.querySelector("[name=saldo]").click()')
      await cliente.esperarTexto(/Pedir \$335/)
      await cliente.evaluar('() => document.querySelector("[name=saldo]").click()')
      await cliente.clic('Pedir $285')
      await cliente.esperarTexto(/Pagas al recibir\s+\$285\.00/)
      await ver(cliente, '[aria-label=Resumen]')
      await revisar(cliente, 'pedido')
      const segundo = await ultimo()
      assert.equal(segundo.saldoUsado.toFixed(2), '50.00')

      // El repartidor sabe cuánto cobrar y por qué.
      await prisma.pedido.update({ where: { id: segundo.id }, data: { estado: 'ASIGNADO', repartidorId: repartidor.id, aceptadoEn: new Date() } })
      const reparto = await abrir()
      await entrarConPin(reparto, 'repartidor', repartidor.id)
      await ir(reparto, `#/pedidos/${segundo.id}`)
      await reparto.esperarTexto(/El cliente usó su saldo y te paga \$50\.00 menos/)
      await revisar(reparto, 'repartidor')
      await entregar(segundo.id)
      await ir(reparto, '#/cierre')
      await reparto.esperarTexto(/Saldo de clientes que te abona Pedimo \(ya contado arriba\)\s+\$50\.00/)

      // Reglas: todo empieza apagado.
      await ir(admin, '#/admin/reglas')
      await admin.esperarTexto(/nadie toma su pedido\s+Nada[\s\S]*IVA de la comisión del negocio\s+No se cobra\s+Se retiene con RFC\s+Nada/)
      await admin.clic('Editar impuestos')
      await admin.esperarTexto(/¿Sumar el IVA a la comisión del negocio\?/)
      await admin.evaluar('() => { document.querySelector("select[name=cobrarIvaComision]").value = "SI" }')
      await admin.escribir('input[name=retencionIsrConRfc]', '2.5')
      await ver(admin, 'select[name=cobrarIvaComision]')
      await revisar(admin, 'impuestos')
      await admin.clic('Guardar reglas')
      await admin.esperarTexto(/Se suma 16\.00%\s+Se retiene con RFC\s+ISR 2\.50% e IVA 0\.00%/)

      // El cambio aplica desde el lunes; para ver el renglón en esta semana se adelanta.
      const { vigenteHasta, ...vigentes } = await prisma.parametros.findFirst({ where: { vigenteHasta: null } })
      assert.equal(vigenteHasta, null)
      await prisma.parametros.deleteMany()
      await prisma.parametros.create({ data: { ...vigentes, vigenteDesde: new Date('2026-01-01') } })
      const negocio = await abrir()
      await entrarConPin(negocio, 'restaurante', restaurante.id)
      await negocio.esperarTexto(/Pedidos/)
      await ir(negocio, '#/restaurante/ventas')
      // $600 de venta: $60 de comisión, $9.60 de IVA y $50 del reembolso.
      await negocio.esperarTexto(/Comisión de la semana\s+\$60\.00\s+IVA de la comisión\s+\$9\.60\s+Reembolsos a clientes\s+\$50\.00[\s\S]*Total por pagar\s+\$119\.60/)
      await ver(negocio, '[aria-label="Corte semanal"]')
      await revisar(negocio, 'corte')

      await ir(admin, '#/admin/reportes')
      await admin.esperarTexto(/Utilidad/)
      await revisar(admin, 'reportes')
      await ir(admin, `#/admin/restaurantes/${restaurante.id}`)
      await admin.esperarTexto(/Sus precios incluyen IVA/)
      await ir(admin, '#/admin/pedidos')
      await admin.esperarTexto(/De ello, pagado con su saldo\s+\$50\.00/)
      await revisar(admin, 'pedidos')
      assert.deepEqual(navegadores.flatMap((n) => n.errores), [])
    } finally {
      for (const nav of navegadores) await nav.cerrar()
      await restaurarReglas()
    }
  }))
