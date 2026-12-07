// Integración: recorrido del restaurante en Edge contra el backend real en pedimo_test.
// Con PEDIMO_CAPTURAS=<carpeta> guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { diaLocal } from '../../src/cierre.js'
import {
  conServidores, CONTRASENA_ADMIN, crearAdministrador, darPin, entrarConPin, entrarEn, PIN, TELEFONO_ADMIN, TEXTO_INTENTOS, URL_VITE,
} from './arnes.js'
import { abrirNavegador } from './navegador.js'

const { sembrar } = createRequire(import.meta.url)('../../../backend/prisma/seed.js')

// Cada pestaña con un texto que solo aparece cuando ya cargó.
const PESTANAS = [['Pedidos', /Actualizar lista/], ['Nuevo', /Ver total/], ['Menú', /Nuevo producto/], ['Ventas', /Plazo de pago/], ['Reclamos', /Pedimo revisa/]]

test('recorrido del restaurante en el navegador', (t) =>
  conServidores(t, async (prisma, { verificarBase, crearPedidoEjemplo, crearPedido, CLAVE_PRUEBA }) => {
    await verificarBase(prisma)
    await sembrar(prisma) // tarifas y parámetros del documento, solo en pedimo_test

    // Restaurante A con menú y un pedido entregado hoy; restaurante B con un pedido de hoy.
    const dia = diaLocal(new Date())
    const { restaurante: a, repartidor, pedido: anterior } = await crearPedidoEjemplo(prisma)
    const b = await prisma.restaurante.create({ data: { nombre: 'Otra fonda', direccion: 'Centro 2', contacto: '555-0009' } })
    await prisma.productoMenu.createMany({
      data: [
        { restauranteId: a.id, nombre: 'Guisado', precio: '125.50' },
        { restauranteId: a.id, nombre: 'Refresco', precio: '49.00' },
        { restauranteId: a.id, nombre: 'Agotado', precio: '10.00', activo: false },
        { restauranteId: b.id, nombre: 'Platillo ajeno', precio: '80.00' },
      ],
    })
    const entregado = await crearPedido(prisma, { restauranteId: a.id, repartidorId: repartidor.id, estado: 'ENTREGADO', dia })
    const ajeno = await crearPedido(prisma, { restauranteId: b.id, dia, claveEntrega: 'CLAVE-AJENA' })
    await prisma.pedido.update({ where: { id: ajeno.id }, data: { clienteNombre: 'Cliente ajeno' } })

    for (const { id } of [a, b]) await darPin(prisma, { restauranteId: id })
    await darPin(prisma, { repartidorId: repartidor.id })
    await crearAdministrador(prisma)

    const nav = await abrirNavegador()
    const captura = (nombre) => process.env.PEDIMO_CAPTURAS && nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `restaurante-${nombre}.png`))
    const ir = (hash) => nav.evaluar('(h) => { location.hash = h }', hash)
    const html = () => nav.evaluar('() => document.documentElement.innerHTML')
    const agregar = (nombre) => nav.evaluar(`(n) => document.querySelector('[aria-label="Agregar ' + n + '"]').click()`, nombre)
    let seguir = true
    /** Cada paso depende del anterior: si uno falla, los siguientes no se dan por verificados. */
    const paso = (nombre, fn) =>
      t.test(nombre, { skip: !seguir && 'falló un paso anterior' }, async () => {
        seguir = false
        await fn()
        seguir = true
      })
    let nuevo // pedido creado desde la pantalla

    try {
      await paso('1. sin sesión, cualquier ruta muestra el acceso', async () => {
        await nav.comando('Page.navigate', { url: `${URL_VITE}/#/restaurante/ventas` })
        assert.ok((await nav.esperarTexto(/Quiero unirme/)).includes(TEXTO_INTENTOS))
        await nav.clic('Entrar')
        await nav.esperarTexto(/Escribe tu teléfono/)
        await entrarConPin(nav, 'restaurante', a.id, '111111')
        assert.ok((await nav.esperarTexto(/Los datos de acceso no son correctos/)).includes(TEXTO_INTENTOS))
        assert.deepEqual(await nav.evaluar('() => ({ ...localStorage })'), {})
        await captura('acceso')
        await entrarConPin(nav, 'restaurante', a.id)
        await nav.esperarTexto(/Plazo de pago/) // la ruta que se había pedido
        assert.ok(!(await nav.evaluar('() => JSON.stringify({ ...localStorage })')).includes(PIN))
        await nav.clic('Pedidos')
        await nav.esperarTexto(new RegExp(`Pedido ${entregado.id}\\s+Entregado`))
      })

      await paso('1b. si la sesión vence a medio pedido, pide el PIN sin borrar lo escrito', async () => {
        await nav.clic('Nuevo')
        await nav.esperarTexto(/Guisado/)
        await agregar('Guisado')
        await nav.escribir('#distanciaKm', '2')
        for (const campo of ['clienteNombre', 'clienteDireccion']) await nav.escribir(`#${campo}`, 'Prueba')
        await nav.escribir('#clienteTelefono', '7475550101')
        await prisma.sesion.updateMany({ data: { expiraEn: new Date(0) } })
        await nav.clic('Ver total')
        assert.ok((await nav.esperarTexto(/Tu sesión venció/)).includes(TEXTO_INTENTOS))
        await nav.escribir('#secreto', PIN)
        await nav.clic('Entrar')
        await nav.esperarTexto(/Después de 5 intentos/, false)
        assert.equal(await nav.evaluar('() => document.querySelector("#clienteNombre").value'), 'Prueba')
        await nav.clic('Ver total')
        await nav.esperarTexto(/Total que paga el cliente\s+\$155\.50/)
        // Las consultas de una pantalla también se repiten solas al volver a entrar.
        await prisma.sesion.updateMany({ data: { expiraEn: new Date(0) } })
        await nav.clic('Reclamos')
        await nav.esperarTexto(/Después de 5 intentos/)
        await nav.escribir('#secreto', PIN)
        await nav.clic('Entrar')
        await nav.esperarTexto(/Pedimo revisa/)
        await nav.esperarTexto(/Tu sesión|Después de 5 intentos/, false)
      })

      await paso('1c. menú: con todo desactivado, "Nuevo" lleva al menú; alta, edición, desactivación y activación', async () => {
        const activos = await prisma.productoMenu.findMany({ where: { restauranteId: a.id, activo: true }, select: { id: true } })
        const originales = { id: { in: activos.map((p) => p.id) } }
        await prisma.productoMenu.updateMany({ where: originales, data: { activo: false } })
        await nav.clic('Nuevo')
        await nav.esperarTexto(/No tienes productos activos/)
        await nav.clic('Ir a tu menú')
        assert.doesNotMatch(await nav.esperarTexto(/Agotado\s+Desactivado/), /Platillo ajeno/)
        await prisma.productoMenu.updateMany({ where: originales, data: { activo: true } })

        const producto = () => prisma.productoMenu.findFirst({ where: { restauranteId: a.id, nombre: 'Taco' } })
        await nav.clic('Nuevo producto')
        await nav.escribir('[name="nombre"]', 'Taco')
        await nav.escribir('[name="precio"]', '12,5')
        await nav.clic('Agregar al menú')
        await nav.esperarTexto(/Escribe el precio en pesos/)
        await nav.escribir('[name="precio"]', '15.50')
        await nav.clic('Agregar al menú')
        await nav.esperarTexto(/Taco\s+\$15\.50/)
        await nav.clic('Editar Taco')
        await nav.escribir('[name="precio"]', '18')
        await nav.clic('Guardar producto')
        await nav.esperarTexto(/Taco\s+\$18\.00/)
        assert.equal((await producto()).precio.toFixed(2), '18.00')
        await captura('menu')

        await nav.clic('Desactivar Taco')
        await nav.clic('Confirmar desactivación')
        await nav.esperarTexto(/Taco\s+Desactivado/)
        assert.equal((await producto()).activo, false)
        await nav.clic('Activar Taco')
        await nav.clic('Confirmar activación')
        await nav.esperarTexto(/Taco\s+\$18\.00/)
        await nav.clic('Nuevo')
        await nav.esperarTexto(/Taco\s+\$18\.00/) // ya se puede pedir
        await prisma.productoMenu.delete({ where: { id: (await producto()).id } }) // los pasos siguientes cuentan productos
        await nav.clic('Pedidos')
        await nav.esperarTexto(/Actualizar lista/)
      })

      await paso('2. nuevo pedido: solo su menú activo, y pide los datos del cliente', async () => {
        await nav.clic('Nuevo')
        const texto = await nav.esperarTexto(/Guisado\s+\$125\.50[\s\S]*Refresco\s+\$49\.00/)
        assert.doesNotMatch(texto, /Agotado|Platillo ajeno/)
        await nav.clic('Ver total')
        await nav.esperarTexto(/Elige al menos un producto/)
        await agregar('Guisado')
        await agregar('Guisado')
        await agregar('Refresco')
        await nav.escribir('#distanciaKm', '4.51')
        await nav.clic('Ver total')
        await nav.esperarTexto(/Escribe el nombre del cliente/)
        await nav.escribir('#clienteNombre', 'Ana Prueba')
        await nav.escribir('#clienteTelefono', '747-555-0101')
        await nav.escribir('#clienteDireccion', 'Calle 5')
        await nav.clic('Ver total')
        await nav.esperarTexto(/fuera de la zona de cobertura/)
        await nav.evaluar('() => window.scrollTo(0, 0)')
        await captura('nuevo')
      })

      await paso('3. día futuro o de una semana con corte: muestra el mensaje del servidor y no borra lo escrito', async () => {
        const antes = await prisma.pedido.count()
        const crearCorte = (lunes, domingo) =>
          prisma.corte.create({
            data: { restauranteId: a.id, periodoInicio: new Date(lunes), periodoFin: new Date(domingo), comisionTotal: '0' },
          })
        const escrito = () => nav.evaluar(`() => [
          ...['clienteNombre', 'clienteTelefono', 'clienteDireccion', 'distanciaKm', 'dia'].map((id) => document.getElementById(id).value),
          ...[...document.querySelectorAll('output')].map((o) => o.value),
        ]`)
        const conDia = (d) => ['Ana Prueba', '747-555-0101', 'Calle 5', '2', d, '2', '1']
        await nav.escribir('#distanciaKm', '2')

        const futuro = diaLocal(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000))
        await nav.fijarValor('#dia', futuro)
        await nav.clic('Ver total')
        await nav.esperarTexto(/No se pueden registrar pedidos con fecha futura/)
        assert.deepEqual(await escrito(), conDia(futuro))

        await crearCorte('2026-11-02', '2026-11-08')
        await nav.fijarValor('#dia', '2026-11-04')
        await nav.clic('Ver total')
        await nav.esperarTexto(/La semana del 2 de noviembre de 2026 ya tiene corte; no se pueden registrar pedidos ahí/)
        await captura('semana-con-corte')
        assert.deepEqual(await escrito(), conDia('2026-11-04'))

        // El corte se guarda entre ver el total y confirmar.
        await nav.fijarValor('#dia', '2026-11-11')
        await nav.clic('Ver total')
        await nav.esperarTexto(/Revisa el pedido/)
        await crearCorte('2026-11-09', '2026-11-15')
        await nav.clic('Confirmar pedido')
        const texto = await nav.esperarTexto(/La semana del 9 de noviembre de 2026 ya tiene corte/)
        assert.doesNotMatch(texto, /No sabemos si el pedido quedó registrado/)
        await nav.clic('Corregir')
        await nav.esperarTexto(/Ver total/)
        assert.deepEqual(await escrito(), conDia('2026-11-11'))
        await nav.fijarValor('#dia', dia)
        assert.equal(await prisma.pedido.count(), antes)
      })

      await paso('4. muestra los montos del servidor antes de guardar ($300 a 2 km)', async () => {
        const antes = await prisma.pedido.count()
        await nav.escribir('#distanciaKm', '2')
        await nav.clic('Ver total')
        await nav.esperarTexto(/Productos\s+\$300\.00\s+Envío\s+\$30\.00\s+Total que paga el cliente\s+\$330\.00\s+Tu comisión al entregarse\s+\$30\.00/)
        await captura('confirmar')
        assert.equal(await prisma.pedido.count(), antes)
      })

      await paso('5. si se pierde la respuesta, confirmar otra vez no duplica', async () => {
        const antes = await prisma.pedido.count()
        // El servidor guarda el pedido, pero el teléfono no recibe la respuesta.
        await nav.evaluar(`() => {
          const original = window.fetch
          window.fetch = async (...args) => { window.fetch = original; await original(...args); throw new TypeError('sin señal') }
        }`)
        await nav.clic('Confirmar pedido')
        await nav.esperarTexto(/Sin conexión[\s\S]*No sabemos si el pedido quedó registrado/)
        assert.equal(await prisma.pedido.count(), antes + 1)
        assert.equal(await nav.evaluar(`() => [...document.querySelectorAll('button')].find((b) => b.innerText === 'Corregir').disabled`), true)
        await nav.clic('Confirmar pedido')
        await nav.esperarTexto(/Clave de entrega/)
        assert.equal(await prisma.pedido.count(), antes + 1)
        nuevo = await prisma.pedido.findFirst({ where: { clienteNombre: 'Ana Prueba' } })
        assert.equal(nuevo.restauranteId, a.id)
        assert.equal(nuevo.pagadoAnticipado, false)
      })

      await paso('6. el detalle muestra la clave; las listas, no', async () => {
        await nav.esperarTexto(new RegExp(`Clave de entrega\\s+${nuevo.claveEntrega}[\\s\\S]*Total del cliente\\s+\\$330\\.00`))
        await captura('detalle')
        // Clave distintiva para buscarla en todo el HTML.
        await prisma.pedido.update({ where: { id: nuevo.id }, data: { claveEntrega: CLAVE_PRUEBA } })
        await nav.comando('Page.reload')
        await nav.esperarTexto(new RegExp(CLAVE_PRUEBA))
        await nav.clic('Volver a los pedidos')
        await nav.esperarTexto(new RegExp(`Pedido ${nuevo.id}\\s+Sin repartidor\\s+Ana Prueba, Calle 5`))
        await captura('lista')
        for (const [pestana, listo] of PESTANAS) {
          await nav.clic(pestana)
          await nav.esperarTexto(listo)
          assert.ok(!(await html()).includes(CLAVE_PRUEBA), pestana)
        }
        assert.ok(!(await nav.evaluar('() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }])')).includes(CLAVE_PRUEBA))
      })

      await paso('7. cancela con motivo obligatorio', async () => {
        await ir(`#/restaurante/pedidos/${nuevo.id}`)
        await nav.esperarTexto(/Cancelar pedido/)
        await nav.clic('Cancelar pedido')
        await nav.clic('Confirmar cancelación')
        await nav.esperarTexto(/Escribe el motivo/)
        assert.equal((await prisma.pedido.findUnique({ where: { id: nuevo.id } })).estado, 'PENDIENTE')
        await nav.escribir('textarea', 'Se acabó el guisado')
        await nav.clic('Confirmar cancelación')
        const texto = await nav.esperarTexto(/Cancelado\s+Motivo: Se acabó el guisado/)
        assert.doesNotMatch(texto, /Cancelar pedido|Clave de entrega|transferencia|comisión/)
        const p = await prisma.pedido.findUnique({ where: { id: nuevo.id } })
        assert.deepEqual([p.estado, p.motivoCancelacion], ['CANCELADO', 'Se acabó el guisado'])
      })

      await paso('8. ventas y corte estimado: solo el entregado suma comisión', async () => {
        await prisma.reclamo.create({
          data: { pedidoId: entregado.id, motivo: 'Comida incorrecta', evidencia: 'Mensaje', montoDescontar: '10.50', estado: 'APROBADO' },
        })
        await nav.clic('Ventas')
        const grupos = String.raw`Ventas entregadas \(1 pedido\)\s+\$300\.00\s+En curso \(0 pedidos\)\s+\$0\.00\s+Cancelados \(1 pedido\)\s+\$300\.00\s+`
        // Ventas del día.
        await nav.esperarTexto(new RegExp(grupos + String.raw`Comisión del día\s+\$30\.00`))
        // Corte de la semana.
        await nav.esperarTexto(/Corte semanal\s+Estimado[\s\S]*Es un estimado/)
      })

      await paso('9. corte guardado: muestra sus montos y no dice estimado', async () => {
        await prisma.corte.create({
          data: {
            restauranteId: a.id, periodoInicio: new Date('2026-11-16'), periodoFin: new Date('2026-11-22'),
            comisionTotal: '45.00', descuentos: '50.00', estado: 'PENDIENTE',
          },
        })
        // Semana del lunes 16 al domingo 22 de noviembre de 2026.
        await nav.fijarValor('#dia-ventas', '2026-11-18')
        const texto = await nav.esperarTexto(/Corte semanal\s+Por pagar[\s\S]*Comisión por pagar\s+\$0\.00\s+Saldo a tu favor\s+\$5\.00\s+Plazo de pago: martes.*24 de noviembre/)
        assert.doesNotMatch(texto, /estimado/i)
        // De vuelta a hoy: el estimado completo, con el reclamo aprobado y los $5 a favor del corte anterior.
        await nav.fijarValor('#dia-ventas', dia)
        await nav.esperarTexto(/Comisión de la semana\s+\$30\.00\s+Descuentos por reclamos\s+\$10\.50\s+Saldo a favor del corte anterior\s+\$5\.00\s+Comisión por pagar\s+\$14\.50\s+Plazo de pago: martes/)
        await captura('ventas')
        await nav.evaluar('() => window.scrollTo(0, document.body.scrollHeight)')
        await captura('corte')
      })

      await paso('10. reclamos: solo lectura', async () => {
        await nav.clic('Reclamos')
        await nav.esperarTexto(new RegExp(`Pedido ${entregado.id}\\s+Aprobado[\\s\\S]*Comida incorrecta[\\s\\S]*\\$10\\.50`))
        await captura('reclamos')
        assert.equal(await nav.evaluar(`() => document.querySelectorAll('main button, main input, main textarea').length`), 0)
      })

      await paso('11. no ve pedidos de otro restaurante', async () => {
        await nav.clic('Pedidos')
        await nav.esperarTexto(new RegExp(`Pedido ${nuevo.id}`))
        assert.doesNotMatch(await html(), new RegExp(`Cliente ajeno|restaurante/pedidos/${ajeno.id}"`))
        await ir(`#/restaurante/pedidos/${ajeno.id}`)
        await nav.esperarTexto(/Pedido no encontrado/)
        assert.doesNotMatch(await html(), /CLAVE-AJENA|Cliente ajeno/)

        // Al cambiar de restaurante no queda nada del anterior.
        for (const [desde, hacia, propio, deOtro] of [[a, b, /Cliente ajeno/, /Ana Prueba/], [b, a, /Ana Prueba/, /Cliente ajeno/]]) {
          await nav.clic(desde.nombre)
          await nav.clic('Cerrar sesión')
          await entrarConPin(nav, 'restaurante', hacia.id)
          await nav.esperarTexto(propio)
          assert.doesNotMatch(await html(), deOtro)
        }
      })

      await paso('12. el pago anticipado no se ofrece ni se muestra; solo sale el aviso de devolver la transferencia', async () => {
        await prisma.pedido.update({ where: { id: anterior.id }, data: { pagadoAnticipado: true, dia: new Date(dia) } })
        for (const [pestana, listo] of PESTANAS) {
          await nav.clic(pestana)
          await nav.esperarTexto(listo)
          assert.doesNotMatch(await nav.evaluar('() => document.body.innerHTML'), /anticipad|transferencia/i, pestana)
        }
        await ir(`#/restaurante/pedidos/${anterior.id}`)
        await nav.esperarTexto(/Si cancelas, la transferencia debe devolverse fuera del sistema/)
        await nav.clic('Cancelar pedido')
        await nav.esperarTexto(/¿Por qué se cancela/)
        await nav.escribir('textarea', 'El cliente ya no lo quiso')
        await nav.clic('Confirmar cancelación')
        await nav.esperarTexto(/La transferencia debe devolverse fuera del sistema/)
        await captura('cancelado-aviso')
        assert.doesNotMatch(await nav.evaluar('() => document.body.innerHTML'), /anticipad/i)
      })

      await paso('13. con sesión de restaurante, abrir la app o la ruta de otro rol lleva a su inicio', async () => {
        for (const hash of ['#/pedidos', '#/admin/tarifas', '']) {
          await ir('#/restaurante/ventas')
          await nav.esperarTexto(/Plazo de pago/)
          await ir(hash)
          await nav.esperarTexto(/Actualizar lista/)
          assert.equal(await nav.evaluar('() => location.hash'), '#/restaurante/pedidos', hash)
        }
      })

      await paso('14. la misma pantalla de acceso abre el inicio del rol de cada cuenta', async () => {
        const hash = () => nav.evaluar('() => location.hash')
        await nav.clic(a.nombre)
        await nav.clic('Cerrar sesión')
        await entrarConPin(nav, 'repartidor', repartidor.id)
        await nav.esperarTexto(/Mis pedidos[\s\S]*Última sincronización/)
        assert.equal(await hash(), '#/pedidos')

        await nav.clic(repartidor.nombre)
        await nav.clic('Cerrar sesión')
        await entrarEn(nav, TELEFONO_ADMIN, CONTRASENA_ADMIN)
        await nav.esperarTexto(/Pedidos del día[\s\S]*Salir/)
        assert.equal(await hash(), '#/admin/pedidos')

        await nav.clic('Salir')
        await entrarConPin(nav, 'restaurante', a.id)
        await nav.esperarTexto(/Actualizar lista/)
        assert.equal(await hash(), '#/restaurante/pedidos')
      })
      assert.deepEqual(nav.errores, [], 'Errores de JavaScript en la página')
    } finally {
      await nav.cerrar()
    }
  }))
