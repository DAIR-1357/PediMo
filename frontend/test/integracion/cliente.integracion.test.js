// El cliente pide desde el catálogo, con tres navegadores a la vez (cliente, negocio y repartidor) contra el backend real.
// Los pasos dependen uno del otro. Con PEDIMO_CAPTURAS guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { conServidores, darPin, entrarConPin, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const require = createRequire(import.meta.url)
const { sembrar } = require('../../../backend/prisma/seed.js')
const { leerIne } = require('../../../backend/src/ine.js')

const TELEFONO = '7471112233'
const CLAVE = 'mi clave de prueba'
// Al norte del centro del mapa, que es donde se marca la casa: 0.79 km en línea recta × 1.30, tramo de $25.
const NEGOCIO = { latitud: '17.660000', longitud: '-99.373100' }

test('pedido desde la app del cliente', { timeout: 180_000 }, (t) =>
  conServidores(t, async (prisma, ayudantes, { leerCodigo }) => {
    await sembrar(prisma)
    const crearNegocio = (nombre) => prisma.restaurante.create({ data: { nombre, direccion: 'Centro 1', contacto: '7470001111', ...NEGOCIO } })
    const fonda = await crearNegocio('Fonda Atliaca')
    const cerrado = await crearNegocio('Papelería Luna')
    await prisma.restaurante.update({ where: { id: cerrado.id }, data: { recibePedidosApp: true, abierto: false } })
    await prisma.productoMenu.createMany({
      data: [
        { restauranteId: fonda.id, nombre: 'Taco', precio: '125.50', seccion: 'Antojitos', descripcion: 'Con piña' },
        { restauranteId: fonda.id, nombre: 'Agua', precio: '49.00' },
        { restauranteId: cerrado.id, nombre: 'Cuaderno', precio: '30.00' },
      ],
    })
    const repartidor = await prisma.repartidor.create({
      data: { nombre: 'Beto', telefono: '7470002222', disponibleHasta: new Date('2100-01-01'), ...leerIne('PRUEBA000000000000') },
    })
    await darPin(prisma, { restauranteId: fonda.id })
    await darPin(prisma, { repartidorId: repartidor.id })

    const navegadores = []
    const abrir = async (nombre) => {
      const nav = await abrirNavegador()
      navegadores.push([nombre, nav])
      await nav.comando('Page.navigate', { url: `${URL_VITE}/` })
      return nav
    }
    const ir = (nav, hash) => nav.evaluar('(h) => { location.hash = h }', hash)
    /** Además de la captura, ninguna pantalla se desliza de lado. */
    const revisar = async (nav, nombre) => {
      assert.equal(await nav.evaluar('() => document.documentElement.scrollWidth <= innerWidth'), true, `${nombre} se desborda`)
      if (process.env.PEDIMO_CAPTURAS) await nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `cliente-${nombre}.png`))
    }
    const tocarMapa = async (nav) => {
      await nav.esperarTexto(/Toca el mapa justo donde entregamos/)
      const hasta = Date.now() + 10_000
      while (!(await nav.evaluar('() => Boolean(document.querySelector(".mapa.leaflet-container"))'))) assert.ok(Date.now() < hasta, 'El mapa no cargó')
      const { x, y } = await nav.evaluar(`() => {
        const m = document.querySelector('.mapa')
        m.scrollIntoView({ block: 'center' })
        const r = m.getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      }`)
      for (const type of ['mousePressed', 'mouseReleased']) await nav.comando('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 })
      await nav.esperarTexto(/Ubicación marcada/)
    }
    const tocar = async (nav, etiqueta) => {
      const hasta = Date.now() + 10_000
      while (!(await nav.evaluar('(e) => { const b = document.querySelector(`[aria-label="${e}"]`); b?.click(); return Boolean(b) }', etiqueta))) {
        assert.ok(Date.now() < hasta, `No hay botón: ${etiqueta}`)
      }
    }
    /** Del carrito vacío a la pantalla de confirmar. */
    const llenarCarrito = async (nav) => {
      await ir(nav, `#/c/negocio/${fonda.id}`)
      await nav.esperarTexto(/Antojitos[\s\S]*Taco/i)
      await tocar(nav, 'Agregar Taco')
      await nav.clic('Ver carrito')
      await nav.clic('Continuar')
      await nav.esperarTexto(/¿Cómo pagas\?[\s\S]*Pedir (y pagar )?\$/)
    }
    const ultimo = () => prisma.pedido.findFirst({ orderBy: { id: 'desc' } })

    let seguir = true
    const paso = (nombre, fn) =>
      t.test(nombre, { skip: !seguir && 'falló un paso anterior' }, async () => {
        seguir = false
        await fn()
        seguir = true
      })

    try {
      const negocio = await abrir('negocio')
      const cliente = await abrir('cliente')
      const reparto = await abrir('repartidor')

      await paso('1. el negocio activa su tienda', async () => {
        await entrarConPin(negocio, 'restaurante', fonda.id)
        await negocio.clic('Tienda')
        await negocio.esperarTexto(/no aparece en la app/)
        await negocio.clic('Aparecer en la app')
        await negocio.esperarTexto(/Cambios guardados/)
        const { abierto } = await prisma.restaurante.findUnique({ where: { id: fonda.id } })
        if (!abierto) await negocio.clic('Abrir')
        await negocio.esperarTexto(/pueden pedir/)
        await negocio.escribir('#minimo-tienda', '100')
        await negocio.clic('Guardar datos')
        const hasta = Date.now() + 10_000
        while ((await prisma.restaurante.findUnique({ where: { id: fonda.id } })).pedidoMinimo.toFixed(2) !== '100.00') assert.ok(Date.now() < hasta, 'No se guardó el mínimo')
        await negocio.esperarTexto(/Cambios guardados/)
        await negocio.evaluar('() => document.querySelector(".casilla input").click()')
        await negocio.esperarTexto(/Copiar a todos los días/)
        await revisar(negocio, 'tienda')
        // Abierto todo el día, para que la prueba no dependa de la hora.
        await negocio.fijarValor('[aria-label="Lunes: abre"]', '00:00')
        await negocio.fijarValor('[aria-label="Lunes: cierra"]', '23:59')
        await negocio.clic('Copiar a todos los días')
        await negocio.clic('Guardar horario')
        await negocio.esperarTexto(/Cambios guardados/)
        const { horario } = await prisma.restaurante.findUnique({ where: { id: fonda.id } })
        assert.deepEqual(horario['0'], [['00:00', '23:59']])
        await ir(negocio, '#/restaurante/menu')
        await negocio.esperarTexto(/Con piña/)
        await revisar(negocio, 'menu-negocio')
      })

      await paso('2. sin cuenta se ve el catálogo, se busca y se llena el carrito', async () => {
        await cliente.evaluar('() => location.reload()')
        await cliente.esperarTexto(/Fonda Atliaca[\s\S]*Abierto[\s\S]*Papelería Luna[\s\S]*Cerrado/)
        await revisar(cliente, 'inicio')
        await cliente.escribir('[type=search]', 'cuad')
        await cliente.esperarTexto(/Cuaderno[\s\S]*\$30\.00/)
        await cliente.clic('Cuaderno')
        await cliente.esperarTexto(/Ahora no recibe pedidos/)
        assert.doesNotMatch(await cliente.evaluar('() => document.body.innerText'), /Agregar/)
        await ir(cliente, `#/c/negocio/${fonda.id}`)
        await tocar(cliente, 'Agregar Taco')
        await tocar(cliente, 'Agregar uno: Taco')
        await tocar(cliente, 'Agregar Agua')
        await cliente.esperarTexto(/Ver carrito \(3\) · \$300\.00/)
        await revisar(cliente, 'menu')
        await cliente.clic('Ver carrito')
        await cliente.esperarTexto(/Productos, sin envío/)
        await cliente.escribir('input[id^=notas-]', 'Sin cebolla')
        await revisar(cliente, 'carrito')
        await cliente.clic('Continuar')
      })

      await paso('3. crea su cuenta y regresa a confirmar con su carrito', async () => {
        await cliente.esperarTexto(/Entra o crea tu cuenta/)
        await revisar(cliente, 'entrar')
        await cliente.clic('Crear mi cuenta')
        await cliente.esperarTexto(/Para pedir, primero comprobamos/)
        await cliente.escribir('#telefono-registro', TELEFONO)
        await cliente.clic('Enviar código')
        await cliente.esperarTexto(/Escribe el código/)
        await cliente.escribir('#codigo', leerCodigo(TELEFONO))
        await cliente.clic('Verificar')
        await cliente.esperarTexto(/Tu nombre/)
        await cliente.escribir('#nombre-registro', 'Ana López')
        for (const campo of ['#contrasena', '#repetida']) await cliente.escribir(campo, CLAVE)
        await cliente.clic('Guardar y continuar')
        await cliente.esperarTexto(/Nueva dirección/)
        assert.equal(await cliente.evaluar('() => location.hash'), '#/c/confirmar')
      })

      await paso('4. marca su dirección, ve el total del servidor y pide en efectivo', async () => {
        await cliente.escribir('#direccion', 'Calle 5')
        await cliente.clic('Guardar dirección')
        await cliente.esperarTexto(/Marca en el mapa/)
        await tocarMapa(cliente)
        await revisar(cliente, 'direccion')
        await prisma.restaurante.update({ where: { id: fonda.id }, data: { pedidoMinimo: '350.00' } })
        await cliente.clic('Guardar dirección')
        await cliente.esperarTexto(/Te faltan \$50\.00 en productos para el pedido mínimo/)
        await revisar(cliente, 'minimo')
        await prisma.restaurante.update({ where: { id: fonda.id }, data: { pedidoMinimo: '100.00' } })
        await ir(cliente, '#/c/carrito')
        await cliente.clic('Continuar')
        await cliente.esperarTexto(/Cuota de servicio\s+\$5\.00\s+Total\s+\$330\.00\s+Pedir \$330\.00/)
        assert.doesNotMatch(await cliente.evaluar('() => document.body.innerText'), /Cambió el precio/)
        await cliente.escribir('#notas', 'Toca fuerte')
        // Propina escrita a mano: sin una cantidad válida no se puede pedir.
        const propina = (i) => cliente.evaluar('(i) => document.querySelectorAll("[name=propina]")[i].click()', i)
        await propina(3)
        await cliente.escribir('#otra-propina', '500')
        await cliente.esperarTexto(/La propina puede ser de hasta \$200\.00/)
        assert.equal(await cliente.evaluar('() => document.querySelector(".barra-accion button").disabled'), true)
        await revisar(cliente, 'propina')
        await propina(1)
        await cliente.esperarTexto(/Propina\s+\$10\.00\s+Total\s+\$340\.00/)
        await revisar(cliente, 'confirmar')
        // La cuota cambia mientras decide: se le avisa y ve el total nuevo antes de pedir.
        await prisma.parametros.updateMany({ where: { vigenteHasta: null }, data: { cuotaServicio: '6.00' } })
        await cliente.clic('Pedir $340.00')
        await cliente.esperarTexto(/El total cambió: ahora es de \$341\.00/)
        await prisma.parametros.updateMany({ where: { vigenteHasta: null }, data: { cuotaServicio: '5.00' } })
        await ir(cliente, '#/c/carrito')
        await cliente.clic('Continuar')
        await cliente.esperarTexto(/Pedir \$330\.00/)
        await cliente.escribir('#notas', 'Toca fuerte')
        await propina(1)
        await cliente.clic('Pedir $340.00')
        await cliente.esperarTexto(/Esperando que el negocio acepte[\s\S]*Pagas al recibir[\s\S]*\$340\.00/)
        await revisar(cliente, 'esperando')
        await cliente.esperarTexto(/Carrito \(/, false)
        const p = await ultimo()
        assert.deepEqual([p.estado, p.origen, p.metodoPago, p.notas, p.montoComida.toFixed(2), p.tarifaCliente.toFixed(2)], ['POR_CONFIRMAR', 'APP', 'EFECTIVO', 'Toca fuerte', '300.00', '25.00'])
        assert.deepEqual([p.cuotaServicio.toFixed(2), p.propina.toFixed(2)], ['5.00', '10.00'])
        assert.equal(await prisma.pedido.count(), 1)
      })

      await paso('5. el negocio lo ve, lo acepta y el cliente se entera sin tocar nada', async () => {
        await ir(negocio, '#/restaurante/pedidos')
        await negocio.esperarTexto(/Tienes 1 pedido por aceptar[\s\S]*Por aceptar/)
        await revisar(negocio, 'por-aceptar')
        await negocio.clic('Pedido 1')
        await negocio.esperarTexto(/Sin cebolla[\s\S]*Toca fuerte/)
        await revisar(negocio, 'responder')
        await negocio.clic('Aceptar, listo en 20 min')
        await negocio.esperarTexto(/Sin repartidor[\s\S]*estaría listo/)
        assert.doesNotMatch(await negocio.evaluar('() => document.body.innerText'), /clave/i)
        await cliente.esperarTexto(/En preparación · listo[\s\S]*clave de entrega/)
      })

      await paso('6. el repartidor lo toma, lo recoge y lo entrega con la clave del cliente', async () => {
        await entrarConPin(reparto, 'repartidor', repartidor.id)
        await ir(reparto, '#/disponibles')
        await reparto.esperarTexto(/Tu ganancia\s+\$32\.50[\s\S]*Pagas al negocio\s+\$300\.00[\s\S]*incluye \$10\.00 de propina/)
        await revisar(reparto, 'disponible-propina')
        await reparto.clic('Tomar pedido 1')
        await reparto.clic('Pedido 1')
        await reparto.esperarTexto(/Toca fuerte[\s\S]*Ver en el mapa[\s\S]*\$340\.00/)
        await cliente.esperarTexto(/El repartidor va por tu pedido[\s\S]*Beto/)
        await reparto.clic('Marcar recogido')
        await cliente.esperarTexto(/En camino[\s\S]*ubicación/)
        await revisar(cliente, 'en-camino')
        const clave = await cliente.evaluar('() => document.querySelector(".clave").innerText')
        await reparto.escribir('#clave-entrega', clave)
        await reparto.clic('Marcar entregado')
        await cliente.esperarTexto(/Entregado/)
        await cliente.esperarTexto(/Tu clave de entrega/, false)
        assert.equal((await ultimo()).estado, 'ENTREGADO')
        // Comisión de envío $2.50 + cuota $5.
        await ir(reparto, '#/cierre')
        await reparto.esperarTexto(/Efectivo a entregar\s+\$7\.50\s+Tus ganancias\s+\$32\.50\s+De ellas, propinas\s+\$10\.00\s+Total cobrado a clientes\s+\$340\.00/)
        await revisar(reparto, 'cierre-propina')
      })

      await paso('7. el cliente cancela mientras nadie responde, y el negocio rechaza otro con motivo', async () => {
        await llenarCarrito(cliente)
        await cliente.clic('Pedir $')
        await cliente.clic('Cancelar pedido')
        await cliente.clic('Confirmar cancelación')
        await cliente.esperarTexto(/Cancelado por el cliente/)

        await llenarCarrito(cliente)
        await cliente.clic('Pedir $')
        await cliente.esperarTexto(/Esperando que el negocio acepte/)
        const { id } = await ultimo()
        await ir(negocio, `#/restaurante/pedidos/${id}`)
        await negocio.clic('Rechazar pedido')
        await negocio.escribir('textarea', 'Se acabó el pastor')
        await negocio.clic('Confirmar rechazo')
        await negocio.esperarTexto(/Rechazado[\s\S]*Se acabó el pastor/)
        await cliente.esperarTexto(/no pudo aceptar tu pedido[\s\S]*Se acabó el pastor/)
        await ir(cliente, '#/c/pedidos')
        await cliente.esperarTexto(/Pedido 3[\s\S]*Pedido 2[\s\S]*Pedido 1/)
        await revisar(cliente, 'pedidos')
      })

      await paso('8. con tarjeta: si no pasa se intenta con otra, y al aprobar nadie paga en efectivo', async () => {
        await llenarCarrito(cliente)
        await cliente.evaluar('() => document.querySelectorAll("[name=metodo]")[1].click()')
        await cliente.clic('Pedir y pagar $155.50')
        await cliente.esperarTexto(/Pago de prueba/)
        await cliente.clic('Rechazar el pago')
        await cliente.esperarTexto(/Esperando tu pago/)
        await cliente.esperarTexto(/puedes intentar con otra/)
        await revisar(cliente, 'pago-pendiente')
        // Aunque se haya cerrado la pestaña, el servidor dice dónde pagar.
        await cliente.evaluar('() => sessionStorage.clear()')
        await cliente.clic('Continuar al pago')
        await cliente.esperarTexto(/Pago de prueba/)
        // "Atrás" regresa al pedido, y desde ahí se puede continuar.
        await cliente.evaluar('() => history.back()')
        await cliente.clic('Continuar al pago')
        await cliente.clic('Aprobar el pago')
        await cliente.esperarTexto(/Esperando que el negocio acepte[\s\S]*no pagues nada al recibir/)
        const { id } = await ultimo()
        await ir(negocio, `#/restaurante/pedidos/${id}`)
        await negocio.esperarTexto(/Tarjeta, pagado en la app/)
        await negocio.clic('Aceptar, listo en 20 min')
        await negocio.esperarTexto(/Sin repartidor/)
        await ir(reparto, '#/disponibles')
        await reparto.esperarTexto(/Pagas al negocio\s+\$0\.00[\s\S]*no pagues al negocio ni cobres/)
        await reparto.clic(`Tomar pedido ${id}`)
        await reparto.clic(`Pedido ${id}`)
        await reparto.esperarTexto(/Cobras al cliente\s+\$0\.00/)

        // Ya entregado, el negocio ve en su corte lo que le paga Pedimo: productos menos comisiones.
        await prisma.pedido.update({ where: { id }, data: { estado: 'ENTREGADO' } })
        await ir(negocio, '#/restaurante/ventas')
        await negocio.esperarTexto(/Productos pagados con tarjeta \(los cobró Pedimo\)\s+\$125\.50\s+Pedimo te paga\s+\$/)
        await revisar(negocio, 'corte-tarjeta')
      })

      await paso('8b. con tarjeta y ya recogido, el repartidor cancela: queda en revisión y el negocio lo cobra', async () => {
        await llenarCarrito(cliente)
        await cliente.evaluar('() => document.querySelectorAll("[name=metodo]")[1].click()')
        await cliente.esperarTexto(/nadie recibe el pedido, tu pago no se devuelve/)
        await revisar(cliente, 'confirmar-tarjeta')
        await cliente.clic('Pedir y pagar $155.50')
        await cliente.clic('Aprobar el pago')
        await cliente.esperarTexto(/Esperando que el negocio acepte/)
        const { id } = await ultimo()
        await ir(negocio, `#/restaurante/pedidos/${id}`)
        await negocio.clic('Aceptar, listo en 20 min')
        await negocio.esperarTexto(/Sin repartidor/)
        await ir(reparto, '#/disponibles')
        await reparto.clic(`Tomar pedido ${id}`)
        await reparto.clic(`Pedido ${id}`)
        await reparto.clic('Marcar recogido')
        await cliente.esperarTexto(/En camino/)
        await reparto.clic('Cancelar pedido')
        await reparto.esperarTexto(/Ya lo recogiste. Pedimo revisará qué pasó/)
        await revisar(reparto, 'repartidor-cancelar')
        await reparto.escribir('textarea', 'Nadie abrió')
        await reparto.clic('Confirmar cancelación')
        await cliente.esperarTexto(/Estamos revisando por qué no se entregó/)
        await revisar(cliente, 'en-revision')
        await negocio.esperarTexto(/Pedimo te lo paga en tu corte/)
        assert.deepEqual([(await ultimo()).porResolver, (await prisma.pago.findUnique({ where: { pedidoId: id } })).estado], [true, 'APROBADO'])
        await ir(reparto, '#/cierre')
        await reparto.esperarTexto(new RegExp(`Tu cuenta con Pedimo[\\s\\S]*Pedido ${id}\\s+En revisión`))
        await revisar(reparto, 'repartidor-cuenta')
      })

      await paso('9. sin respuesta del servidor se puede repetir el envío y no se duplica', async () => {
        const antes = await prisma.pedido.count()
        await llenarCarrito(cliente)
        // El pedido llega al servidor, pero la respuesta se pierde.
        await cliente.evaluar(`() => {
          const real = window.fetch
          window.fetch = async (url, opciones) => {
            const r = await real(url, opciones)
            if (!String(url).endsWith('/cuenta/pedidos') || opciones?.method !== 'POST') return r
            window.fetch = real
            throw new TypeError('respuesta perdida')
          }
        }`)
        await cliente.clic('Pedir $')
        await cliente.esperarTexto(/No sabemos si tu pedido llegó/)
        await cliente.clic('Intentar de nuevo')
        await cliente.esperarTexto(/Esperando que el negocio acepte/)
        assert.equal(await prisma.pedido.count(), antes + 1)
      })

      await paso('9b. no paga en efectivo: el repartidor lo marca, la app lo bloquea y el administrador lo desbloquea', async () => {
        const { id, clienteId } = await ultimo()
        // Cuenta nueva en efectivo: los entregados pasan a otra cuenta para ver el tope y luego se devuelven.
        const entregados = { clienteId, estado: 'ENTREGADO' }
        const ids = (await prisma.pedido.findMany({ where: entregados, select: { id: true } })).map((p) => p.id)
        const otra = await prisma.cliente.create({ data: { nombre: 'Otra cuenta', telefono: '7470001234' } })
        await prisma.pedido.updateMany({ where: { id: { in: ids } }, data: { clienteId: otra.id } })
        await llenarCarrito(cliente)
        await cliente.esperarTexto(/puedes tener uno en efectivo a la vez[\s\S]*Puedes pagar con tarjeta/)
        await revisar(cliente, 'sin-efectivo')
        await ir(cliente, '#/c/carrito')
        await tocar(cliente, 'Quitar uno: Taco')
        await prisma.pedido.updateMany({ where: { id: { in: ids } }, data: { clienteId } })
        await prisma.cliente.delete({ where: { id: otra.id } })

        // Libera al repartidor del pedido con tarjeta que sigue en su lista.
        await prisma.pedido.updateMany({ where: { repartidorId: repartidor.id, estado: { in: ['ASIGNADO', 'RECOGIDO'] } }, data: { estado: 'ENTREGADO' } })
        await ir(negocio, `#/restaurante/pedidos/${id}`)
        await negocio.clic('Aceptar, listo en 20 min')
        await negocio.esperarTexto(/Sin repartidor/)
        await prisma.repartidor.update({ where: { id: repartidor.id }, data: { capitalMaximo: '100.00' } })
        await ir(reparto, '#/pedidos')
        await ir(reparto, '#/disponibles')
        await reparto.esperarTexto(/No te alcanza tu capital/)
        await revisar(reparto, 'sin-capital')
        await prisma.repartidor.update({ where: { id: repartidor.id }, data: { capitalMaximo: '500.00' } })
        await reparto.clic('Actualizar lista')
        await reparto.esperarTexto(/No te alcanza tu capital/, false)
        await reparto.clic(`Tomar pedido ${id}`)
        await reparto.clic(`Pedido ${id}`)
        assert.doesNotMatch(await reparto.evaluar('() => document.body.innerText'), /El cliente no pagó/)
        await reparto.clic('Marcar recogido')
        await reparto.clic('El cliente no pagó')
        await reparto.esperarTexto(/Regresa los productos al negocio/)
        await revisar(reparto, 'impago')
        await reparto.escribir('textarea', 'Dijo que no traía dinero')
        await reparto.clic('Confirmar que no pagó')
        const hasta = Date.now() + 10_000
        while (!(await prisma.cliente.findUnique({ where: { id: clienteId } })).bloqueadoPorImpago) assert.ok(Date.now() < hasta, 'No se bloqueó')
        await ir(cliente, '#/c/perfil')
        await cliente.esperarTexto(/Tienes un pedido sin pagar/)
        await prisma.cliente.update({ where: { id: clienteId }, data: { bloqueadoPorImpago: false } })
      })

      await paso('9c. el negocio crea una promoción, el cliente la ve y la paga, y al pausarla vuelve el precio', async () => {
        await ir(negocio, '#/restaurante/menu')
        await negocio.clic('Promociones en la app')
        await negocio.esperarTexto(/Todavía no tienes promociones/)
        await negocio.clic('Nueva promoción')
        await negocio.escribir('[name=nombre]', 'Día del taco')
        await negocio.escribir('[name=porcentaje]', '20')
        await negocio.evaluar('() => document.querySelector("[value=ALGUNOS]").click()')
        await negocio.clic('Guardar promoción')
        await negocio.esperarTexto(/Elige al menos un producto/)
        await negocio.evaluar('() => [...document.querySelectorAll("[name=producto]")].find((e) => e.closest("label").innerText.includes("Taco")).click()')
        await revisar(negocio, 'promocion-nueva')
        await negocio.clic('Guardar promoción')
        await negocio.esperarTexto(/Día del taco\s+Vigente\s+20% de descuento en Taco\s+Solo el/)
        await revisar(negocio, 'promociones')

        await ir(cliente, '#/c/inicio')
        await cliente.esperarTexto(/Hasta 20% de descuento/)
        await revisar(cliente, 'inicio-promocion')
        await ir(cliente, `#/c/negocio/${fonda.id}`)
        await cliente.esperarTexto(/Taco[\s\S]*\$100\.40\s+\$125\.50\s+−20%/)
        await tocar(cliente, 'Agregar Taco')
        await revisar(cliente, 'negocio-promocion')
        await cliente.clic('Ver carrito')
        await cliente.esperarTexto(/Te ahorras\s+\$25\.10\s+Productos, sin envío\s+\$100\.40/)
        await cliente.clic('Continuar')
        // $100.40 de productos + $25 de envío + $5 de cuota
        await cliente.esperarTexto(/Productos\s+\$125\.50\s+Descuento\s+-\$25\.10\s+Envío\s+\$25\.00\s+Cuota de servicio\s+\$5\.00\s+Total\s+\$130\.40/)
        assert.doesNotMatch(await cliente.evaluar('() => document.body.innerText'), /Cambió el precio/)
        await cliente.clic('Pedir $130.40')
        await cliente.esperarTexto(/Descuento\s+-\$25\.10[\s\S]*Pagas al recibir\s+\$130\.40/)
        await revisar(cliente, 'pedido-promocion')
        const { id, comisionRestaurante } = await ultimo()
        assert.equal(comisionRestaurante.toFixed(2), '10.04')
        await ir(negocio, `#/restaurante/pedidos/${id}`)
        await negocio.esperarTexto(/Descuento\s+-\$25\.10/)
        await cliente.clic('Cancelar pedido')
        await cliente.clic('Confirmar cancelación')
        await cliente.esperarTexto(/Cancelado por el cliente/)

        await ir(negocio, '#/restaurante/promociones')
        await negocio.clic('Pausar Día del taco')
        await negocio.clic('Confirmar pausa')
        await negocio.esperarTexto(/Día del taco\s+Pausada/)
        await ir(cliente, `#/c/negocio/${fonda.id}`)
        await cliente.esperarTexto(/Taco[\s\S]*\$125\.50/)
        assert.doesNotMatch(await cliente.evaluar('() => document.body.innerText'), /−20%/)
      })

      await paso('10. perfil, direcciones, otro negocio y cerrar sesión', async () => {
        await ir(cliente, '#/c/direcciones')
        await cliente.esperarTexto(/Casa[\s\S]*Predeterminada[\s\S]*Calle 5/)
        await revisar(cliente, 'direcciones')
        await prisma.restaurante.update({ where: { id: cerrado.id }, data: { abierto: true } })
        await ir(cliente, `#/c/negocio/${fonda.id}`)
        await tocar(cliente, 'Agregar Taco')
        await ir(cliente, `#/c/negocio/${cerrado.id}`)
        await tocar(cliente, 'Agregar Cuaderno')
        await cliente.esperarTexto(/Tu carrito tiene productos de Fonda Atliaca/)
        await cliente.clic('Vaciar y agregar')
        await cliente.esperarTexto(/Ver carrito \(1\) · \$30\.00/)
        await ir(cliente, '#/c/perfil')
        await cliente.esperarTexto(/Ana López/)
        await revisar(cliente, 'perfil')
        await cliente.clic('Cerrar sesión')
        await cliente.esperarTexto(/Fonda Atliaca[\s\S]*Entrar/)
        await cliente.esperarTexto(/Carrito \(/, false)
        assert.equal(await cliente.evaluar('() => localStorage.getItem("pedimo.clienteSesion")'), null)
        await ir(cliente, '#/c/pedidos')
        await cliente.escribir('#secreto', CLAVE)
        await cliente.clic('Entrar')
      })

      for (const [nombre, nav] of navegadores) assert.deepEqual(nav.errores, [], `Errores de JavaScript: ${nombre}`)
    } finally {
      for (const [, nav] of navegadores) await nav.cerrar()
    }
  }, { mensajes: 'simulado', pagos: 'simulado' }))
