// Integración: pantallas del repartidor en Edge contra el backend real en pedimo_test.
// Con PEDIMO_CAPTURAS=<carpeta> guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { conServidores, correoDe, darPin, entrarConPin, PIN, telefonoDe, TEXTO_INTENTOS, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const { prepararActivacion } = createRequire(import.meta.url)('../../../backend/src/credenciales.js')

/** Contenido de IndexedDB por tabla, leído sin pasar por almacen.js. */
const LEER_INDEXEDDB = `() => new Promise((resolve, reject) => {
  const abrir = indexedDB.open('pedimo-repartidor')
  abrir.onerror = () => reject(abrir.error)
  abrir.onsuccess = () => {
    const db = abrir.result
    const tablas = {}
    const tx = db.transaction([...db.objectStoreNames])
    for (const n of db.objectStoreNames) tx.objectStore(n).getAll().onsuccess = (e) => { tablas[n] = e.target.result }
    tx.oncomplete = () => { db.close(); resolve(tablas) }
  }
})`

/** Lugares de la página, fuera de IndexedDB, donde aparece el texto. */
const BUSCAR_EN_PAGINA = `(texto) => {
  const lugares = []
  if (document.documentElement.innerHTML.includes(texto)) lugares.push('DOM')
  if ([...document.querySelectorAll('input, textarea')].some((e) => e.value.includes(texto))) lugares.push('campos')
  if (decodeURIComponent(location.href).includes(texto)) lugares.push('URL')
  if (JSON.stringify(history.state ?? null).includes(texto)) lugares.push('history')
  if (JSON.stringify({ ...localStorage }).includes(texto)) lugares.push('localStorage')
  if (JSON.stringify({ ...sessionStorage }).includes(texto)) lugares.push('sessionStorage')

  // Estado, props y refs de todos los componentes de React, incluida la versión anterior de cada uno.
  const raiz = document.getElementById('root')
  const llave = Object.keys(raiz).find((k) => k.startsWith('__reactContainer$'))
  if (!llave) throw new Error('No se encontró el árbol de React')
  const vistos = new Set()
  const contiene = (inicio) => {
    const porVer = [inicio]
    while (porVer.length) {
      const v = porVer.pop()
      if (typeof v === 'string' && v.includes(texto)) return true
      if (v === null || typeof v !== 'object' || v instanceof Node || v === window || vistos.has(v)) continue
      vistos.add(v)
      for (const k of Object.keys(v)) porVer.push(v[k])
    }
    return false
  }
  let componentes = 0
  const fibras = [raiz[llave]]
  const fibrasVistas = new Set()
  let enReact = false
  while (fibras.length) {
    const f = fibras.pop()
    if (!f || fibrasVistas.has(f)) continue
    fibrasVistas.add(f)
    componentes++
    if (contiene(f.memoizedState) || contiene(f.memoizedProps) || contiene(f.pendingProps)) enReact = true
    fibras.push(f.child, f.sibling, f.alternate)
  }
  if (componentes < 10) throw new Error('El árbol de React no se recorrió')
  if (enReact) lugares.push('React')
  return lugares
}`

test('pantallas del repartidor en el navegador', (t) =>
  conServidores(t, async (prisma, ayudantes, { leerCodigo }) => {
    const { limpiarTablas, crearPedidoEjemplo, crearPedido, CLAVE_PRUEBA } = ayudantes
    const nav = await abrirNavegador()
    const leerLocal = () => nav.evaluar(LEER_INDEXEDDB)
    const captura = (nombre) => process.env.PEDIMO_CAPTURAS && nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `${nombre}.png`))

    /** Base y navegador limpios, y la app abierta con un repartidor que tiene un pedido por estado pedido. */
    async function empezar(estados, { pinMalo } = {}) {
      await nav.sinSenal(false)
      await nav.comando('Page.navigate', { url: 'about:blank' })
      await nav.comando('Storage.clearDataForOrigin', { origin: URL_VITE, storageTypes: 'all' })
      await limpiarTablas(prisma)
      const { restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: estados[0], asignado: true })
      // Con capital para varios pedidos de $300: aquí se prueba otra cosa.
      await prisma.repartidor.update({ where: { id: repartidor.id }, data: { capitalMaximo: '2000.00' } })
      const pedidos = [pedido]
      for (const estado of estados.slice(1)) {
        pedidos.push(await crearPedido(prisma, {
          restauranteId: restaurante.id, repartidorId: estado === 'PENDIENTE' ? null : repartidor.id, estado,
        }))
      }
      await darPin(prisma, { repartidorId: repartidor.id })
      await nav.comando('Page.navigate', { url: `${URL_VITE}/` })
      await entrarConPin(nav, 'repartidor', repartidor.id, pinMalo)
      if (pinMalo) return { pedidos, repartidor }
      await nav.esperarTexto(/Última sincronización/)
      await nav.esperarTexto(/Pedido 1/)
      return { pedidos, repartidor }
    }

    const casos = {
      'la clave de entrega solo existe en el cambio encolado': async () => {
        const { pedidos: [pedido] } = await empezar(['RECOGIDO'])
        await captura('pedidos')
        await nav.clic('Pedido 1')
        await nav.esperarTexto(/Cobras al cliente\s+\$330\.00/)
        await captura('detalle')
        await nav.sinSenal(true)
        await nav.esperarTexto(/Sin conexión/)
        await nav.escribir('#clave-entrega', CLAVE_PRUEBA)
        // Controles: la búsqueda encuentra un dato que sí está en React, y la clave mientras está escrita en el campo.
        assert.deepEqual(await nav.evaluar(BUSCAR_EN_PAGINA, 'Cliente Prueba'), ['DOM', 'React'])
        assert.deepEqual(await nav.evaluar(BUSCAR_EN_PAGINA, CLAVE_PRUEBA), ['campos'])
        await nav.clic('Marcar entregado')
        await nav.esperarTexto(/Entregado, por enviar/)
        await nav.esperarTexto(/1 cambio por enviar/)
        await captura('sin-conexion')

        assert.deepEqual(await nav.evaluar(BUSCAR_EN_PAGINA, CLAVE_PRUEBA), [])
        const { cola, ...resto } = await leerLocal()
        assert.deepEqual(cola.map((c) => [c.a, c.estado, c.claveEntrega]), [['ENTREGADO', 'PENDIENTE', CLAVE_PRUEBA]])
        assert.equal(JSON.stringify(resto).includes(CLAVE_PRUEBA), false)
        // Tampoco al volver al detalle.
        await nav.clic('Pedido 1')
        await nav.esperarTexto(/Volver a mis pedidos/)
        assert.deepEqual(await nav.evaluar(BUSCAR_EN_PAGINA, CLAVE_PRUEBA), [])

        // Al recuperar señal se envía sola y la clave desaparece del teléfono.
        await nav.sinSenal(false)
        await nav.esperarTexto(/ya no está en tu lista/)
        assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).estado, 'ENTREGADO')
        assert.equal(JSON.stringify(await leerLocal()).includes(CLAVE_PRUEBA), false)
        assert.deepEqual(await nav.evaluar(BUSCAR_EN_PAGINA, CLAVE_PRUEBA), [])
      },

      'con dos pedidos activos, tomar otro muestra el 409 y no borra nada': async () => {
        const { pedidos } = await empezar(['ASIGNADO', 'RECOGIDO', 'PENDIENTE'])
        const antes = await leerLocal()
        assert.equal(antes.pedidos.length, 2)
        await nav.clic('Disponibles')
        await nav.esperarTexto(/Tomar pedido 3/)
        await nav.clic('Tomar pedido 3')
        await nav.esperarTexto(/Ya tienes 2 pedidos activos/)
        await captura('disponibles-409')
        await nav.esperarTexto(/Tomar pedido 3/) // sigue en la lista
        const despues = await leerLocal()
        for (const tabla of ['pedidos', 'cola', 'rechazos', 'descartes']) assert.deepEqual(despues[tabla], antes[tabla], tabla)
        const enServidor = await prisma.pedido.findUnique({ where: { id: pedidos[2].id } })
        assert.deepEqual([enServidor.estado, enServidor.repartidorId], ['PENDIENTE', null])
        await nav.clic('Pedidos')
        await nav.esperarTexto(/Pedido 1[\s\S]*Pedido 2/)
      },

      'tomar un pedido disponible y recogerlo': async () => {
        const { repartidor } = await empezar(['ASIGNADO', 'PENDIENTE'])
        await nav.clic('Disponibles')
        await nav.esperarTexto(/Tomar pedido 2/)
        await nav.clic('Tomar pedido 2')
        await nav.esperarTexto(/Mis pedidos[\s\S]*Pedido 2/)
        await nav.clic('Pedido 2')
        await nav.esperarTexto(/Marcar recogido/)
        await nav.clic('Marcar recogido')
        await nav.esperarTexto(/Clave de entrega/)
        await nav.esperarTexto(/por enviar/, false)
        const enServidor = await prisma.pedido.findUnique({ where: { id: 2 } })
        assert.deepEqual([enServidor.estado, enServidor.repartidorId], ['RECOGIDO', repartidor.id])
      },

      'no disponible: no ve pedidos nuevos y conserva los suyos; al vencer la hora lo muestra': async () => {
        const { repartidor } = await empezar(['ASIGNADO', 'PENDIENTE'])
        await nav.clic('Disponibles')
        await nav.esperarTexto(/Estás disponible[\s\S]*Tomar pedido 2/)
        await captura('disponible')
        await nav.clic('Dejar de recibir')
        await nav.esperarTexto(/No estás disponible[\s\S]*Actívate para ver los pedidos/)
        await nav.esperarTexto(/Tomar pedido 2/, false)
        await captura('no-disponible')
        await nav.clic('Pedidos')
        await nav.esperarTexto(/No estás disponible[\s\S]*Pedido 1/)
        await nav.clic('Activarme')
        await nav.esperarTexto(/Estás disponible/)
        await nav.clic('Disponibles')
        await nav.esperarTexto(/Tomar pedido 2/)

        // Venció en el servidor: al volver a la app se actualiza.
        await prisma.repartidor.update({ where: { id: repartidor.id }, data: { disponibleHasta: new Date(0) } })
        await nav.evaluar("() => { document.dispatchEvent(new Event('visibilitychange')) }")
        await nav.esperarTexto(/No estás disponible/)
        await nav.sinSenal(true)
        await nav.esperarTexto(/necesitas señal/)
        assert.equal(await nav.evaluar("() => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Activarme').disabled"), true)
      },

      'con pago anticipado no se paga ni se cobra la comida': async () => {
        const { pedidos: [, anticipado] } = await empezar(['ASIGNADO', 'PENDIENTE'])
        await prisma.pedido.update({ where: { id: anticipado.id }, data: { pagadoAnticipado: true } })
        await nav.clic('Disponibles')
        await nav.esperarTexto(/Pagas al negocio\s+\$0\.00[\s\S]*Productos ya pagados/)
        await nav.clic('Tomar pedido 2')
        await nav.esperarTexto(/Pedido 1[\s\S]*Cobrar al cliente\s+\$330\.00[\s\S]*Pedido 2[\s\S]*Cobrar al cliente\s+\$30\.00/)
        await nav.clic('Pedido 2')
        await nav.esperarTexto(/Pagas al negocio\s+\$0\.00\s+Cobras al cliente\s+\$30\.00\s+Tu ganancia\s+\$27\.00\s+Productos ya pagados/)
        await captura('detalle-anticipado')

        // El pedido normal no cambia.
        await nav.clic('Volver a mis pedidos')
        await nav.esperarTexto(/Mis pedidos[\s\S]*Pedido 1/)
        await nav.clic('Pedido 1')
        const normal = await nav.esperarTexto(/Pagas al negocio\s+\$300\.00\s+Cobras al cliente\s+\$330\.00/)
        assert.doesNotMatch(normal, /Productos ya pagados/)
      },

      'un cambio con ERROR se queda hasta descartarlo con motivo': async () => {
        const { pedidos: [pedido] } = await empezar(['ASIGNADO'])
        await nav.sinSenal(true)
        await nav.clic('Pedido 1')
        await nav.esperarTexto(/Marcar recogido/)
        await nav.clic('Marcar recogido')
        await nav.esperarTexto(/Recogido, por enviar/)
        await prisma.pedido.delete({ where: { id: pedido.id } })
        await nav.sinSenal(false)
        await nav.clic('Pedidos')
        await nav.esperarTexto(/no se pudo registrar “Recogido”\s+Pedido no encontrado/)

        // Ni sincronizar de nuevo ni recargar lo descartan.
        await nav.clic('Actualizar')
        await nav.comando('Page.reload')
        await nav.esperarTexto(/Pedido no encontrado/)
        assert.equal((await leerLocal()).cola[0].estado, 'ERROR')

        await nav.clic('Descartar cambio')
        await nav.esperarTexto(/¿Por qué descartas este cambio\?/)
        await nav.clic('Confirmar descarte')
        await nav.esperarTexto(/Escribe el motivo/)
        await captura('descarte')
        assert.equal((await leerLocal()).cola.length, 1)
        await nav.escribir('textarea', 'El restaurante lo quitó')
        await nav.clic('Confirmar descarte')
        await nav.esperarTexto(/Pedido no encontrado/, false)
        const { cola, descartes } = await leerLocal()
        assert.equal(cola.length, 0)
        assert.deepEqual(descartes.map((d) => [d.motivo, d.errorServidor]), [['El restaurante lo quitó', 'Pedido no encontrado']])
        assert.ok(Date.parse(descartes[0].descartadoEn))
        assert.equal(await prisma.cambioSincronizado.count(), 0)
      },

      'al tercer intento de clave se bloquea: avisa a soporte y no ofrece entregar': async () => {
        await empezar(['RECOGIDO'])
        for (let intento = 1; intento <= 3; intento++) {
          await nav.clic('Pedido 1')
          await nav.esperarTexto(/Marcar entregado/)
          await nav.escribir('#clave-entrega', `MALA-${intento}`)
          await nav.clic('Marcar entregado')
          await nav.esperarTexto(/Razón: clave incorrecta/)
          await nav.clic('Entendido')
          await nav.esperarTexto(/Razón: clave incorrecta/, false)
        }
        await nav.evaluar(`() => { location.hash = '#/pedidos/1' }`)
        await nav.esperarTexto(/avisa a soporte/)
        await captura('clave-bloqueada')
        assert.equal(await nav.evaluar(`() => document.querySelector('#clave-entrega')`), null)
        assert.doesNotMatch(await nav.evaluar('() => document.body.innerText'), /Marcar entregado/)
      },

      'soltar: el pedido regresa a la lista y se borra del teléfono': async () => {
        await empezar(['ASIGNADO'])
        await nav.clic('Pedido 1')
        await nav.esperarTexto(/No puedo llevarlo/)
        await nav.clic('No puedo llevarlo')
        await nav.esperarTexto(/regresa a la lista/)
        await captura('soltar')
        await nav.escribir('textarea', 'Se ponchó la moto')
        await nav.clic('Soltar pedido')
        await nav.esperarTexto(/No tienes pedidos asignados/)
        const enServidor = await prisma.pedido.findUnique({ where: { id: 1 } })
        assert.deepEqual([enServidor.estado, enServidor.repartidorId, enServidor.motivoCancelacion], ['PENDIENTE', null, null])
        assert.equal((await leerLocal()).cola.length, 0)
      },

      'cancelar exige motivo': async () => {
        await empezar(['ASIGNADO'])
        await nav.clic('Pedido 1')
        await nav.esperarTexto(/Cancelar pedido/)
        await nav.clic('Cancelar pedido')
        await nav.clic('Confirmar cancelación')
        await nav.esperarTexto(/La cancelación requiere motivo/)
        assert.equal((await leerLocal()).cola.length, 0)
        await nav.escribir('textarea', 'Restaurante cerrado')
        await nav.clic('Confirmar cancelación')
        await nav.esperarTexto(/No tienes pedidos asignados/)
        const enServidor = await prisma.pedido.findUnique({ where: { id: 1 } })
        assert.deepEqual([enServidor.estado, enServidor.motivoCancelacion], ['CANCELADO', 'Restaurante cerrado'])
      },
    }

    const leerGuardado = () => nav.evaluar('() => ({ ...localStorage })')
    const estadoEnServidor = async ({ id }) => (await prisma.pedido.findUnique({ where: { id } })).estado
    /** Sin señal, marca recogido el pedido 1. Termina en su detalle, con un cambio en la cola. */
    async function recogerSinSenal() {
      await nav.sinSenal(true)
      await nav.esperarTexto(/Sin conexión/)
      await nav.clic('Pedido 1')
      await nav.esperarTexto(/Marcar recogido/)
      await nav.clic('Marcar recogido')
      await nav.esperarTexto(/Recogido, por enviar/)
    }

    Object.assign(casos, {
      'acceso: un PIN incorrecto muestra el error y el texto fijo, sin guardar nada; el correcto guarda el token': async () => {
        const { repartidor } = await empezar(['ASIGNADO'], { pinMalo: '111111' })
        const texto = await nav.esperarTexto(/Los datos de acceso no son correctos/)
        assert.ok(texto.includes(TEXTO_INTENTOS))
        assert.deepEqual(await leerGuardado(), {})
        await captura('acceso')
        await entrarConPin(nav, 'repartidor', repartidor.id)
        await nav.esperarTexto(/Última sincronización[\s\S]*Pedido 1/)
        const guardado = await leerGuardado()
        const { id, token } = JSON.parse(guardado['pedimo.repartidorSesion'])
        assert.equal(id, repartidor.id)
        assert.match(token, /^[\w-]{43}$/)
        assert.ok(!JSON.stringify(guardado).includes(PIN))
        assert.deepEqual(await nav.evaluar(BUSCAR_EN_PAGINA, PIN), [])
      },

      'sesión vencida: conserva número, pedidos y cola; con el PIN se envía la cola': async () => {
        const { pedidos: [pedido], repartidor } = await empezar(['ASIGNADO'])
        await recogerSinSenal()
        await prisma.sesion.updateMany({ data: { expiraEn: new Date(0) } })
        const antes = await leerLocal()
        assert.equal(antes.cola.length, 1)

        await nav.sinSenal(false)
        assert.ok((await nav.esperarTexto(/Tu sesión venció[\s\S]*Calle 2/)).includes(TEXTO_INTENTOS)) // el pedido sigue a la vista
        await nav.comando('Page.reload')
        await nav.esperarTexto(/Tu sesión venció[\s\S]*Calle 2/)
        await captura('sesion-vencida')
        const despues = await leerLocal()
        for (const tabla of ['pedidos', 'cola']) assert.deepEqual(despues[tabla], antes[tabla], tabla)
        assert.deepEqual(JSON.parse((await leerGuardado())['pedimo.repartidorSesion']), { id: repartidor.id, token: null })
        assert.equal(await estadoEnServidor(pedido), 'ASIGNADO')

        // También se puede seguir trabajando sin la sesión.
        await nav.escribir('#clave-entrega', CLAVE_PRUEBA)
        await nav.clic('Marcar entregado')
        await nav.esperarTexto(/2 cambios por enviar/)

        assert.equal(await nav.evaluar('() => document.querySelector("#correo")'), null) // solo pide la contraseña
        await nav.escribir('#secreto', PIN)
        await nav.clic('Entrar')
        await nav.esperarTexto(/No tienes pedidos asignados/)
        await nav.esperarTexto(/Tu sesión venció|por enviar/, false)
        assert.equal(await estadoEnServidor(pedido), 'ENTREGADO')
        assert.equal((await leerLocal()).cola.length, 0)
      },

      'acceso perdido: el enlace nuevo se usa en el mismo teléfono y no se pierden los cambios por enviar': async () => {
        const { pedidos: [pedido], repartidor } = await empezar(['ASIGNADO'])
        await recogerSinSenal()
        const { token } = await prisma.$transaction((tx) =>
          prepararActivacion(tx, { rol: 'REPARTIDOR', repartidorId: repartidor.id }, telefonoDe('repartidor', repartidor.id), new Date()))
        await nav.sinSenal(false)
        await nav.esperarTexto(/Tu sesión venció/)
        await nav.evaluar('(h) => { location.hash = h }', `#/activar/${token}`)
        await nav.esperarTexto(/Elige cómo vas a entrar/)
        assert.equal((await leerLocal()).cola.length, 1)
        await nav.escribir('#correo-registro', 'nuevo@prueba.test')
        await nav.clic('Enviar código')
        await nav.esperarTexto(/al correo nuevo@prueba\.test/)
        await nav.escribir('#codigo', leerCodigo('nuevo@prueba.test'))
        await nav.clic('Verificar')
        await nav.esperarTexto(/Correo verificado/)
        for (const campo of ['#contrasena', '#repetida']) await nav.escribir(campo, 'mi clave nueva')
        await nav.clic('Guardar y continuar')
        await nav.esperarTexto(/Pedido 1/) // ya quedó dentro
        await nav.esperarTexto(/Tu sesión venció|por enviar/, false)
        assert.equal(await estadoEnServidor(pedido), 'RECOGIDO')
        assert.equal((await leerLocal()).cola.length, 0)
      },

      'cerrar sesión: con cambios por enviar conserva pedidos y cola; sin ellos, los borra del teléfono': async () => {
        const { pedidos: [pedido], repartidor } = await empezar(['ASIGNADO'])
        await recogerSinSenal()
        await nav.clic(repartidor.nombre)
        await nav.esperarTexto(/1 cambio por enviar/)
        await captura('menu-cuenta')
        // Escape y tocar fuera cierran el menú sin cerrar la sesión.
        for (const cerrar of [
          '() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))',
          '() => document.querySelector("main").dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }))',
        ]) {
          await nav.evaluar(cerrar)
          await nav.esperarTexto(/Cerrar sesión/, false)
          await nav.clic(repartidor.nombre)
          await nav.esperarTexto(/Cerrar sesión/)
        }
        await nav.clic('Cerrar sesión')
        assert.doesNotMatch(await nav.esperarTexto(/Quiero unirme/), /Pedido 1|Calle 2/)
        assert.equal((await leerGuardado())['pedimo.repartidorSesion'], undefined)
        const conCola = await leerLocal()
        assert.deepEqual([conCola.pedidos.length, conCola.cola.length], [1, 1])

        await nav.sinSenal(false)
        assert.equal(await nav.evaluar('() => document.querySelector("#correo").value'), correoDe(telefonoDe('repartidor', repartidor.id)))
        await entrarConPin(nav, 'repartidor', repartidor.id)
        await nav.esperarTexto(/Pedido 1\s+Recogido/)
        await nav.esperarTexto(/por enviar/, false)
        assert.equal(await estadoEnServidor(pedido), 'RECOGIDO')

        // Con señal, la sesión también desaparece del servidor.
        const sesiones = await prisma.sesion.count()
        await nav.clic(repartidor.nombre)
        await nav.clic('Cerrar sesión')
        await nav.esperarTexto(/Quiero unirme/)
        const limite = Date.now() + 5000
        while ((await prisma.sesion.count()) !== sesiones - 1) assert.ok(Date.now() < limite, 'La sesión sigue en el servidor')
        const sinCola = await leerLocal()
        assert.deepEqual([sinCola.pedidos, sinCola.cola], [[], []])
        assert.ok(!JSON.stringify(sinCola).includes('Calle 2'))
      },

      'el cierre separa los montos y avisa de los cambios no incluidos': async () => {
        const { pedidos } = await empezar(['ASIGNADO', 'ENTREGADO'])
        await nav.clic('Cierre')
        await nav.esperarTexto(/0 pedidos entregados/) // el pedido de prueba es de otro día
        await nav.fijarValor('#dia-cierre', '2026-11-25')
        const MONTOS = /1 pedido entregado\s+Efectivo a entregar\s+\$3\.00\s+Tus ganancias\s+\$27\.00\s+Total cobrado a clientes\s+\$330\.00/
        assert.doesNotMatch(await nav.esperarTexto(MONTOS), /no incluye/)
        await captura('cierre')

        // Un cambio por enviar y luego con ERROR: se avisa y los montos no cambian.
        await nav.sinSenal(true)
        await nav.esperarTexto(/Sin conexión/)
        await nav.clic('Pedidos')
        await nav.esperarTexto(/Pedido 1/)
        await nav.clic('Pedido 1')
        await nav.esperarTexto(/Marcar recogido/)
        await nav.clic('Marcar recogido')
        await nav.esperarTexto(/Recogido, por enviar/)
        await nav.clic('Cierre')
        await nav.esperarTexto(/Este cierre no incluye 1 cambio por enviar\.\s+Para ver el cierre necesitas señal/)
        await prisma.pedido.delete({ where: { id: pedidos[0].id } })
        await nav.sinSenal(false)
        await nav.esperarTexto(/Este cierre no incluye 1 cambio con error\./)
        await nav.fijarValor('#dia-cierre', '2026-11-25')
        await nav.esperarTexto(MONTOS)
        await captura('cierre-no-incluidos')
      },

      'con efectivo negativo, la plataforma debe': async () => {
        const { pedidos: [, entregado] } = await empezar(['ASIGNADO', 'ENTREGADO'])
        // Tarifa de $10 con pago mínimo de $15: la plataforma pone $5.
        await prisma.pedido.update({
          where: { id: entregado.id }, data: { tarifaCliente: '10.00', pagoRepartidor: '15.00', comisionEnvio: '-5.00' },
        })
        await nav.clic('Cierre')
        await nav.esperarTexto(/0 pedidos entregados/)
        await nav.fijarValor('#dia-cierre', '2026-11-25')
        const texto = await nav.esperarTexto(/La plataforma te debe\s+\$5\.00\s+Tus ganancias\s+\$15\.00\s+Total cobrado a clientes\s+\$310\.00/)
        assert.doesNotMatch(texto, /Efectivo a entregar|-\$/)
        await captura('cierre-deuda')
      },

      'en desarrollo no se registra el service worker ni se guarda nada en caché': async () => {
        await empezar(['ASIGNADO'])
        const estado = await nav.evaluar(`async () => ({
          soportado: 'serviceWorker' in navigator,
          registros: (await navigator.serviceWorker.getRegistrations()).length,
          caches: await caches.keys(),
        })`)
        assert.deepEqual(estado, { soportado: true, registros: 0, caches: [] })
      },
    })

    try {
      for (const [nombre, caso] of Object.entries(casos)) await t.test(nombre, caso)
      assert.deepEqual(nav.errores, [], 'Errores de JavaScript en la página')
    } finally {
      await nav.cerrar()
    }
  }))
