// Integración: el cliente recibe su clave por el enlace y el negocio no la ve. Con los mensajes simulados.
// Con PEDIMO_CAPTURAS=<carpeta> guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { diaLocal } from '../../src/cierre.js'
import { conServidores, CONTRASENA_ADMIN, crearAdministrador, darPin, entrarConPin, entrarEn, TELEFONO_ADMIN, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const { sembrar } = createRequire(import.meta.url)('../../../backend/prisma/seed.js')

test('mensaje al cliente en el navegador', (t) =>
  conServidores(t, async (prisma, { verificarBase, crearPedidoEjemplo, autorizar }) => {
    await verificarBase(prisma)
    await sembrar(prisma)
    const dia = diaLocal(new Date())
    const { restaurante, repartidor, pedido: ejemplo } = await crearPedidoEjemplo(prisma)
    await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: 'Guisado', precio: '150.00' } })
    await darPin(prisma, { restauranteId: restaurante.id })
    await crearAdministrador(prisma)

    const nav = await abrirNavegador()
    const captura = (nombre) => process.env.PEDIMO_CAPTURAS && nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `mensaje-${nombre}.png`))
    const ir = (hash) => nav.evaluar('(h) => { location.hash = h }', hash)
    const leer = () => prisma.pedido.findFirst({ where: { id: { not: ejemplo.id } } })
    /** Clave que no se confunde con otros números de la página. */
    const ponerClave = (claveEntrega) => prisma.pedido.updateMany({ where: { id: { not: ejemplo.id } }, data: { claveEntrega } })
    const sinSecretos = async () => {
      const { claveEntrega, tokenCliente } = await leer()
      const pagina = await nav.evaluar('() => document.documentElement.innerHTML + JSON.stringify([{ ...localStorage }, { ...sessionStorage }])')
      assert.ok(!pagina.includes(claveEntrega) && !pagina.includes(tokenCliente), 'La clave o el enlace están en la página')
    }
    let seguir = true
    const paso = (nombre, fn) =>
      t.test(nombre, { skip: !seguir && 'falló un paso anterior' }, async () => {
        seguir = false
        await fn()
        seguir = true
      })

    try {
      await paso('1. el negocio registra y ve el estado del mensaje, no la clave', async () => {
        await nav.comando('Page.navigate', { url: `${URL_VITE}/` })
        await entrarConPin(nav, 'restaurante', restaurante.id)
        await nav.esperarTexto(/Actualizar lista/)
        await nav.clic('Nuevo')
        await nav.esperarTexto(/Guisado/)
        for (let i = 0; i < 2; i++) await nav.evaluar(`() => document.querySelector('[aria-label="Agregar Guisado"]').click()`)
        await nav.escribir('#distanciaKm', '2')
        await nav.escribir('#clienteNombre', 'Ana')
        await nav.escribir('#clienteTelefono', '555-0101')
        await nav.escribir('#clienteDireccion', 'Calle 5')
        await nav.clic('Ver total')
        await nav.esperarTexto(/debe tener 10 dígitos/)
        await nav.escribir('#clienteTelefono', '747 555 0101')
        await nav.clic('Ver total')
        await nav.esperarTexto(/Revisa el pedido/)
        await nav.clic('Confirmar pedido')
        await nav.esperarTexto(/Mensaje al cliente\s+Enviado[\s\S]*7475550101/)
        assert.doesNotMatch(await nav.evaluar('() => document.body.innerText'), /Díctasela/)
        await ponerClave('QZ7K-UNO')
        await sinSecretos()
        await captura('negocio')
      })

      await paso('2. reenviar muy pronto explica por qué no', async () => {
        await nav.clic('Reenviar')
        await nav.esperarTexto(/Espera un minuto/)
      })

      await paso('3. corregir el teléfono envía otro mensaje e invalida el enlace anterior', async () => {
        const anterior = await leer()
        await nav.clic('Corregir teléfono')
        await nav.escribir('#telefono-nuevo', '123')
        await nav.clic('Corregir y enviar')
        await nav.esperarTexto(/debe tener 10 dígitos/)
        await nav.escribir('#telefono-nuevo', '7475550202')
        await nav.clic('Corregir y enviar')
        await nav.esperarTexto(/Enviado[\s\S]*7475550202/)
        const nuevo = await leer()
        assert.notEqual(nuevo.tokenCliente, anterior.tokenCliente)
        await ir(`#/pedido/${anterior.tokenCliente}`)
        await nav.esperarTexto(/Este enlace ya no sirve/)
      })

      await paso('4. el cliente ve su pedido y su clave, también sin señal', async () => {
        await ponerClave('QZ7K-DOS')
        const { id, tokenCliente } = await leer()
        const encabezados = await autorizar(prisma, 'REPARTIDOR', repartidor.id)
        const tomar = await fetch(`${URL_VITE}/api/repartidor/pedidos/${id}/tomar`, { method: 'POST', headers: encabezados })
        assert.equal(tomar.status, 200)
        await ir(`#/pedido/${tokenCliente}`)
        const texto = await nav.esperarTexto(/Tu clave de entrega\s+QZ7K-DOS[\s\S]*Repartidor: Repartidor Prueba[\s\S]*2 × Guisado[\s\S]*Pagas al recibir\s+\$330\.00/)
        assert.doesNotMatch(texto, /Calle 5|7475550202/)
        await captura('cliente')
        await nav.sinSenal(true)
        await nav.clic('Actualizar')
        await nav.esperarTexto(/QZ7K-DOS|Sin conexión[\s\S]*QZ7K-DOS/)
        await nav.esperarTexto(/Sin conexión/)
        await nav.sinSenal(false)
        await nav.esperarTexto(/Sin conexión/, false)
        assert.equal(await prisma.mensajeCliente.count({ where: { tipo: 'REPARTIDOR' } }), 1)
      })

      await paso('5. el administrador ve la clave solo con motivo', async () => {
        await nav.evaluar('() => localStorage.clear()')
        await ir('#/')
        await nav.comando('Page.reload')
        await entrarEn(nav, TELEFONO_ADMIN, CONTRASENA_ADMIN)
        await nav.esperarTexto(/Mensaje al cliente: Enviado/)
        await sinSecretos()
        await nav.clic('Ver clave para dictarla')
        await nav.clic('Ver clave')
        await nav.esperarTexto(/Escribe el motivo/)
        await nav.escribir('textarea', 'No tiene WhatsApp')
        await nav.clic('Ver clave')
        await nav.esperarTexto(/QZ7K-DOS/)
        await captura('administrador')
        await nav.clic('Ocultar clave')
        await nav.esperarTexto(/QZ7K-DOS/, false)
        const [registro] = await prisma.auditoria.findMany({ where: { accion: 'CLAVE_CONSULTADA' } })
        assert.deepEqual(registro.valorNuevo, { motivo: 'No tiene WhatsApp' })
        assert.equal((await leer()).dia.toISOString().slice(0, 10), dia)
      })
      assert.deepEqual(nav.errores, [], 'Errores de JavaScript en la página')
    } finally {
      await nav.cerrar()
    }
  }, { mensajes: 'simulado' }))
