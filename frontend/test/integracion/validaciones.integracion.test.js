// Integración: documentos vencidos, pedido atorado, bloquear a un cliente y eliminar cuentas, en el navegador.
// Con PEDIMO_CAPTURAS=<carpeta> guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import { Buffer } from 'node:buffer'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { conServidores, correoDe, CONTRASENA_ADMIN, crearAdministrador, darCliente, darPin, entrarConPin, entrarEn, PIN, CORREO_ADMIN, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const require = createRequire(import.meta.url)
const { cifrar } = require('../../../backend/src/fotos.js')
const TELEFONO_ANA = '7473334455'

async function hasta(leer) {
  for (let i = 0; i < 50; i += 1) {
    const valor = await leer()
    if (valor) return valor
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('No se guardó a tiempo')
}

/** Pone una foto en un campo de archivo, como si se tomara. La página la reduce de verdad. */
const PONER_FOTO = `async (selector) => {
  const lienzo = document.createElement('canvas')
  lienzo.width = lienzo.height = 300
  const c = lienzo.getContext('2d')
  c.fillStyle = '#386'
  c.fillRect(0, 0, 300, 300)
  const blob = await new Promise((r) => lienzo.toBlob(r, 'image/jpeg', 0.8))
  const datos = new DataTransfer()
  datos.items.add(new File([blob], 'foto.jpg', { type: 'image/jpeg' }))
  const campo = document.querySelector(selector)
  campo.files = datos.files
  campo.dispatchEvent(new Event('change', { bubbles: true }))
}`

test('validaciones y eliminar la cuenta en el navegador', (t) =>
  conServidores(t, async (prisma, ayudantes) => {
    const { limpiarTablas, crearPedidoEjemplo } = ayudantes
    const { sembrar } = require('../../../backend/prisma/seed.js')
    process.env.PEDIMO_CLAVE_FOTOS = ayudantes.CLAVE_FOTOS_PRUEBA
    const nav = await abrirNavegador()
    const captura = (nombre) => process.env.PEDIMO_CAPTURAS && nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `${nombre}.png`))
    const ir = (hash) => nav.comando('Page.navigate', { url: `${URL_VITE}/${hash}` })

    async function limpio() {
      await nav.comando('Page.navigate', { url: 'about:blank' })
      await nav.comando('Storage.clearDataForOrigin', { origin: URL_VITE, storageTypes: 'all' })
    }
    async function empezar(opciones) {
      await limpio()
      await limpiarTablas(prisma)
      await sembrar(prisma)
      return crearPedidoEjemplo(prisma, opciones)
    }
    async function entrarAdmin(hash) {
      await limpio()
      await crearAdministrador(prisma)
      await ir('')
      await entrarEn(nav, CORREO_ADMIN, CONTRASENA_ADMIN)
      await nav.esperarTexto(/Pedidos/)
      await nav.evaluar('(h) => { location.hash = h }', hash)
    }
    async function crearAna(datos = {}) {
      const ana = await prisma.cliente.create({ data: { nombre: 'Ana López', telefono: TELEFONO_ANA, ...datos } })
      await darCliente(prisma, ana, PIN)
      return ana
    }

    const casos = {
      'licencia vencida: no se activa, manda la nueva, el administrador la aprueba y ya puede': async () => {
        const { repartidor } = await empezar({})
        await prisma.repartidor.update({
          where: { id: repartidor.id },
          data: { tipoVehiculo: 'MOTOCICLETA', disponibleHasta: null, licenciaVence: new Date('2025-01-01'), seguroVence: new Date('2099-01-01') },
        })
        await darPin(prisma, { repartidorId: repartidor.id })
        await ir('')
        await entrarConPin(nav, 'repartidor', repartidor.id)
        await nav.esperarTexto(/licencia.*venc/i)
        await captura('v1-vencida')
        assert.equal(await nav.evaluar(`() => [...document.querySelectorAll('button')].some((b) => /dispon|recibir/i.test(b.innerText) && !b.disabled)`), false)
        await nav.clic('Renovar')
        await nav.esperarTexto(/Renovar documentos/)
        await nav.clic('Renovar licencia')
        await nav.clic('Enviar a revisión')
        await nav.esperarTexto(/Escribe cuándo vence/)
        await nav.fijarValor('#vence-LICENCIA', '2099-06-30')
        await nav.evaluar(PONER_FOTO, '#foto-LICENCIA_FRENTE')
        await nav.evaluar(PONER_FOTO, '#foto-LICENCIA_REVERSO')
        await nav.esperarTexto(/LICENCIA_NUNCA/, false)
        await new Promise((r) => setTimeout(r, 800)) // reducir las fotos
        await captura('v2-renovar')
        await nav.clic('Enviar a revisión')
        await nav.esperarTexto(/Estamos revisando el nuevo/)

        await entrarAdmin('#/admin/documentos')
        await nav.esperarTexto(/Enviado/)
        await captura('v3-admin-documentos')
        await nav.clic('Aprobar')
        await nav.esperarTexto(/30 de junio de 2099/)
        await nav.clic('Confirmar aprobación')
        await nav.esperarTexto(/No hay documentos por revisar/)
        await nav.esperarTexto(/Ya revisados/)
        assert.equal((await prisma.repartidor.findUnique({ where: { id: repartidor.id } })).licenciaVence.toISOString().slice(0, 10), '2099-06-30')
      },

      'pedido atorado: el panel pide llamar y lo regresa a la lista': async () => {
        const { pedido } = await empezar({ estado: 'ASIGNADO', asignado: true })
        const hoy = new Date(Date.now() - 6 * 3_600_000).toISOString().slice(0, 10)
        await prisma.pedido.update({ where: { id: pedido.id }, data: { dia: new Date(hoy), asignadoEn: new Date(Date.now() - 3_600_000), atoradoEn: new Date() } })
        await entrarAdmin('#/admin/pedidos')
        await nav.esperarTexto(/Sigue sin recogerse/)
        await captura('v4-atorado')
        await nav.clic('El repartidor no puede seguir')
        await nav.clic('Confirmar')
        await nav.esperarTexto(/Escribe qué pasó/)
        await nav.evaluar(`() => { const e = document.querySelector('[name=motivo]'); e.focus() }`)
        await nav.comando('Input.insertText', { text: 'Se ponchó' })
        await captura('v5-destrabar')
        await nav.clic('Confirmar')
        await nav.esperarTexto(/Sigue sin recogerse/, false)
        assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).estado, 'PENDIENTE')
      },

      'bloquear a un cliente por su teléfono, y él lo ve en su perfil': async () => {
        await empezar({})
        const ana = await crearAna()
        await entrarAdmin('#/admin/clientes')
        await nav.esperarTexto(/Buscar por teléfono/)
        await nav.escribir('#telefono-cliente', TELEFONO_ANA)
        await nav.clic('Buscar')
        await nav.esperarTexto(/Ana López/)
        await nav.clic('Bloquear')
        await nav.evaluar(`() => document.querySelector('form.formulario textarea').focus()`)
        await nav.comando('Input.insertText', { text: 'Pedidos falsos' })
        await nav.clic('Confirmar bloqueo')
        await nav.esperarTexto(/Lo bloqueaste: Pedidos falsos/)
        await captura('v6-bloqueado')
        assert.equal((await prisma.cliente.findUnique({ where: { id: ana.id } })).motivoBloqueo, 'Pedidos falsos')

        await limpio()
        await ir('#/c/perfil')
        await nav.esperarTexto(/Crear mi cuenta/)
        await nav.escribir('#correo', correoDe(TELEFONO_ANA))
        await nav.escribir('#secreto', PIN)
        await nav.clic('Entrar')
        await nav.esperarTexto(/Tu cuenta está bloqueada para pedir/)
      },

      'el cliente elimina su cuenta desde la página pública': async () => {
        const { pedido } = await empezar({ estado: 'ENTREGADO', asignado: true })
        const ana = await crearAna()
        await prisma.pedido.update({ where: { id: pedido.id }, data: { origen: 'APP', clienteId: ana.id, clienteNombre: 'Ana López', destinoLatitud: 17.55, destinoLongitud: -99.35 } })
        await ir('#/eliminar-cuenta')
        await nav.esperarTexto(/sin instalar la app/)
        await captura('v7-pagina-eliminar')
        await nav.clic('Entrar a mi cuenta de cliente')
        await nav.esperarTexto(/Crear mi cuenta/)
        await nav.escribir('#correo', correoDe(TELEFONO_ANA))
        await nav.escribir('input[type=password]', PIN)
        await nav.clic('Entrar')
        await nav.esperarTexto(/Mis direcciones/)
        await nav.clic('Eliminar mi cuenta')
        await nav.esperarTexto(/Tu contraseña/)
        await nav.escribir('input[type=password]', 'otra cosa')
        await nav.clic('Eliminar para siempre')
        await nav.esperarTexto(/La contraseña no es correcta/)
        await captura('v8-eliminar')
        await nav.escribir('input[type=password]', PIN)
        await nav.clic('Eliminar para siempre')
        await nav.esperarTexto(/Tu cuenta se eliminó/)
        await captura('v9-eliminada')
        assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).clienteNombre, 'Cuenta eliminada')
        await nav.clic('Ir al inicio')
        await nav.esperarTexto(/Entrar/)
      },

      'el repartidor la pide y el administrador la cierra': async () => {
        const { repartidor } = await empezar({})
        const foto = { id: crypto.randomUUID(), tipo: 'ROSTRO' }
        await prisma.foto.create({ data: { ...foto, repartidorId: repartidor.id, contenido: cifrar(foto, Buffer.from([0xff, 0xd8, 0xff, 0, 0xff, 0xd9])) } })
        await darPin(prisma, { repartidorId: repartidor.id })
        await ir('')
        await entrarConPin(nav, 'repartidor', repartidor.id)
        await nav.esperarTexto(/Última sincronización/)
        await nav.evaluar(`() => { location.hash = '#/perfil' }`)
        await nav.clic('Eliminar mi cuenta')
        await nav.escribir('input[type=password]', PIN)
        await nav.clic('Pedir que la eliminen')
        await nav.esperarTexto(/La pediste el/)
        await captura('v10-repartidor-pidio')

        await entrarAdmin('#/admin/repartidores')
        await nav.esperarTexto(/Pidieron eliminar su cuenta/)
        await captura('v11-admin-eliminar')
        await nav.clic('Eliminar la cuenta')
        await nav.clic('Eliminar para siempre')
        await nav.esperarTexto(/Pidieron eliminar su cuenta/, false)
        const quedo = await prisma.repartidor.findUnique({ where: { id: repartidor.id } })
        assert.deepEqual([quedo.nombre, quedo.estado], ['Cuenta eliminada', 'BAJA'])
        await ir('#/admin/repartidores/1')
        await nav.esperarTexto(/Cuenta eliminada/)
        await captura('v12-admin-ficha')
      },

      'selfie: la pide para activarse, el panel la rechaza y lo dice en su pantalla': async () => {
        const { repartidor } = await empezar({})
        await prisma.parametros.updateMany({ data: { diasSelfie: 7 } })
        await prisma.repartidor.update({ where: { id: repartidor.id }, data: { disponibleHasta: null } })
        await darPin(prisma, { repartidorId: repartidor.id })
        await ir('')
        await entrarConPin(nav, 'repartidor', repartidor.id)
        await nav.esperarTexto(/Tómate una selfie para activarte/)
        await captura('v13-selfie')
        await nav.evaluar(PONER_FOTO, '#selfie')
        await nav.esperarTexto(/Cambiar foto/)
        await nav.clic('Enviar selfie')
        await nav.esperarTexto(/Tómate una selfie/, false)
        await nav.clic('Activarme')
        await nav.esperarTexto(/Estás disponible/)

        await entrarAdmin('#/admin/documentos')
        await nav.esperarTexto(/Selfie/)
        await nav.clic('Ver foto enviada (1)')
        await nav.clic('Rechazar')
        await nav.escribir('textarea', 'No se ve tu cara')
        await captura('v14-admin-selfie')
        await nav.clic('Rechazar documento')
        await nav.esperarTexto(/Ya revisados/)
        assert.equal((await prisma.repartidor.findUnique({ where: { id: repartidor.id } })).selfieRechazada, true)
        await limpio()
        await ir('')
        await entrarConPin(nav, 'repartidor', repartidor.id)
        await nav.esperarTexto(/No aceptamos tu última selfie/)
        await captura('v15-selfie-rechazada')
      },

      'alcohol: el cliente declara su edad y el repartidor la confirma antes de la clave': async () => {
        const { repartidor, restaurante } = await empezar({})
        await prisma.parametros.updateMany({ data: { ventaAlcohol: true } })
        await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: true, abierto: true, alcoholAutorizado: true, latitud: 17.666, longitud: -99.38 } })
        const cerveza = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: 'Cerveza', precio: '40.00', esAlcohol: true } })
        const ana = await crearAna()
        await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: 'Casa', direccion: 'Calle 5', latitud: 17.6795, longitud: -99.38 } })
        await limpio()
        await ir(`#/c/negocio/${restaurante.id}`)
        await nav.esperarTexto(/Solo mayores de 18 años/)
        await nav.clic('Agregar')
        await ir('#/c/confirmar')
        await nav.esperarTexto(/Crear mi cuenta/)
        await nav.escribir('#correo', correoDe(TELEFONO_ANA))
        await nav.escribir('#secreto', PIN)
        await nav.clic('Entrar')
        await nav.esperarTexto(/Tu pedido lleva alcohol/)
        await nav.evaluar(`() => document.querySelector('input[name=mayor]').scrollIntoView({ block: 'center' })`)
        await captura('v16-alcohol-cliente')
        await nav.evaluar(`() => document.querySelector('input[name=mayor]').click()`)
        await nav.clic('Pedir $75.00')
        await nav.esperarTexto(/Tu pedido|Pedido/)
        const pedido = await hasta(() => prisma.pedido.findFirst({ where: { clienteId: ana.id, requiereEdad: true, productos: { some: { productoId: cerveza.id } } } }))

        await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: 'RECOGIDO', repartidorId: repartidor.id, aceptadoEn: new Date(), asignadoEn: new Date(), recogidoEn: new Date() } })
        await limpio()
        await darPin(prisma, { repartidorId: repartidor.id })
        await ir('')
        await entrarConPin(nav, 'repartidor', repartidor.id)
        await nav.esperarTexto(/Última sincronización/)
        await nav.evaluar('(h) => { location.hash = h }', `#/pedidos/${pedido.id}`)
        await nav.esperarTexto(/vi su identificación/)
        await nav.escribir('#clave-entrega', pedido.claveEntrega)
        await nav.clic('Marcar entregado')
        await nav.esperarTexto(/Revisa su identificación/)
        await captura('v17-alcohol-repartidor')
        await nav.evaluar(`() => document.querySelector('form input[type=checkbox]').click()`)
        await nav.clic('Marcar entregado')
        await hasta(async () => (await prisma.pedido.findUnique({ where: { id: pedido.id } })).edadRevisadaEn)
      },

      'favoritos, existencias y horario: el negocio los pone y el cliente los ve': async () => {
        const { restaurante } = await empezar({})
        await prisma.restaurante.update({ where: { id: restaurante.id }, data: { nombre: 'Fonda Rosa', recibePedidosApp: true, abierto: true, latitud: 17.666, longitud: -99.38 } })
        const pozole = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: 'Pozole', precio: '80.00' } })
        await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: 'Flan', precio: '30.00' } })
        await limpio()
        await darPin(prisma, { restauranteId: restaurante.id })
        await ir('')
        await entrarConPin(nav, 'restaurante', restaurante.id)
        await nav.esperarTexto(/Pedidos/)
        await nav.evaluar('(h) => { location.hash = h }', '#/restaurante/menu')
        await nav.esperarTexto(/Pozole/)
        await nav.clic('Editar Pozole')
        await nav.escribir('input[name=existencias]', '2')
        await nav.clic('Guardar producto')
        await nav.esperarTexto(/Quedan 2 para la app/)
        await nav.clic('Horario de Flan')
        await nav.evaluar(`() => document.querySelector('.casilla input').click()`)
        await nav.esperarTexto(/Copiar a todos los días/)
        await captura('v18-horario-producto')
        await nav.clic('Guardar horario')
        await nav.esperarTexto(/solo se vende a ciertas horas/)
        await captura('v19-menu-existencias')

        await crearAna()
        await limpio()
        await ir('#/c/entrar')
        await nav.esperarTexto(/Crear mi cuenta/)
        await nav.escribir('#correo', correoDe(TELEFONO_ANA))
        await nav.escribir('#secreto', PIN)
        await nav.clic('Entrar')
        await nav.esperarTexto(/Fonda Rosa/)
        await nav.evaluar('(h) => { location.hash = h }', `#/c/negocio/${restaurante.id}`)
        await nav.esperarTexto(/Quedan 2/)
        await nav.clic('Guardar en favoritos')
        await nav.esperarTexto(/En tus favoritos/)
        await captura('v20-negocio-favorito')
        assert.equal(await prisma.favoritoCliente.count({ where: { restauranteId: restaurante.id } }), 1)
        await nav.evaluar('() => { location.hash = "#/c/inicio" }')
        await nav.esperarTexto(/Tus favoritos/)
        await captura('v21-inicio-favoritos')
        assert.equal((await prisma.productoMenu.findUnique({ where: { id: pozole.id } })).existencias, 2)
      },

      'agotado en un pedido hecho: el cliente permite quitarlo, el negocio lo quita y el cliente paga menos': async () => {
        const { restaurante } = await empezar({})
        await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: true, abierto: true, latitud: 17.666, longitud: -99.38 } })
        await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: 'Pozole', precio: '80.00' } })
        await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: 'Flan', precio: '30.00' } })
        const ana = await crearAna()
        await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: 'Casa', direccion: 'Calle 5', latitud: 17.6795, longitud: -99.38 } })
        await limpio()
        await ir(`#/c/negocio/${restaurante.id}`)
        await nav.esperarTexto(/Pozole/)
        for (const nombre of ['Pozole', 'Flan']) await nav.evaluar('(n) => document.querySelector(`[aria-label="Agregar ${n}"]`).click()', nombre)
        await nav.esperarTexto(/Ver carrito \(2\)/)
        await nav.evaluar('() => { location.hash = "#/c/confirmar" }')
        await nav.esperarTexto(/Crear mi cuenta/)
        await nav.escribir('#correo', correoDe(TELEFONO_ANA))
        await nav.escribir('#secreto', PIN)
        await nav.clic('Entrar')
        await nav.esperarTexto(/¿Y si algo se agotó\?/)
        await nav.evaluar(`() => { const [, quitar] = document.querySelectorAll('input[name=agotado]'); quitar.click(); quitar.scrollIntoView({ block: 'center' }) }`)
        await captura('v22-si-se-agota')
        await nav.clic('Pedir $145.00')
        const pedido = await hasta(() => prisma.pedido.findFirst({ where: { clienteId: ana.id } }))
        assert.equal(pedido.quitarAgotados, true)

        await limpio()
        await darPin(prisma, { restauranteId: restaurante.id })
        await ir('')
        await entrarConPin(nav, 'restaurante', restaurante.id)
        await nav.esperarTexto(/Pedidos/)
        await nav.evaluar('(h) => { location.hash = h }', `#/restaurante/pedidos/${pedido.id}`)
        await nav.esperarTexto(/En cuánto tiempo/)
        await nav.clic('Se agotó algo')
        await nav.evaluar(`() => [...document.querySelectorAll('section[aria-label="Responder el pedido"] label')].find((l) => l.textContent.includes('Flan')).querySelector('input').click()`)
        await captura('v23-quitar-agotado')
        await nav.clic('Aceptar sin lo agotado, listo en 20 min')
        await nav.esperarTexto(/Quitaste por agotado: 1 × Flan/)

        await limpio()
        await ir(`#/c/pedido/${pedido.id}`)
        await nav.esperarTexto(/Crear mi cuenta/)
        await nav.escribir('#correo', correoDe(TELEFONO_ANA))
        await nav.escribir('#secreto', PIN)
        await nav.clic('Entrar')
        await nav.esperarTexto(/Se agotó: 1 × Flan/)
        await nav.esperarTexto(/\$115\.00/)
        await captura('v24-cliente-agotado')
      },
    }

    try {
      for (const [nombre, caso] of Object.entries(casos)) await t.test(nombre, caso)
      assert.deepEqual(nav.errores, [])
    } finally {
      await nav.cerrar()
    }
  }))
