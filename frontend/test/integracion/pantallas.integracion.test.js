// Integración: pantallas del repartidor en Edge contra el backend real en pedimo_test.
// Con PEDIMO_CAPTURAS=<carpeta> guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { conServidores, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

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
  conServidores(t, async (prisma, ayudantes) => {
    const { limpiarTablas, crearPedidoEjemplo, crearPedido, CLAVE_PRUEBA } = ayudantes
    const nav = await abrirNavegador()
    const leerLocal = () => nav.evaluar(LEER_INDEXEDDB)
    const captura = (nombre) => process.env.PEDIMO_CAPTURAS && nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `${nombre}.png`))

    /** Base y navegador limpios, y la app abierta con un repartidor que tiene un pedido por estado pedido. */
    async function empezar(estados) {
      await nav.sinSenal(false)
      await nav.comando('Page.navigate', { url: 'about:blank' })
      await nav.comando('Storage.clearDataForOrigin', { origin: URL_VITE, storageTypes: 'all' })
      await limpiarTablas(prisma)
      const { restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: estados[0], asignado: true })
      const pedidos = [pedido]
      for (const estado of estados.slice(1)) {
        pedidos.push(await crearPedido(prisma, {
          restauranteId: restaurante.id, repartidorId: estado === 'PENDIENTE' ? null : repartidor.id, estado,
        }))
      }
      await nav.comando('Page.navigate', { url: `${URL_VITE}/` })
      await nav.esperarTexto(/Número de repartidor/)
      await nav.escribir('#repartidor-id', String(repartidor.id))
      await nav.clic('Guardar')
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

      'con pago anticipado no se paga ni se cobra la comida': async () => {
        const { pedidos: [, anticipado] } = await empezar(['ASIGNADO', 'PENDIENTE'])
        await prisma.pedido.update({ where: { id: anticipado.id }, data: { pagadoAnticipado: true } })
        await nav.clic('Disponibles')
        await nav.esperarTexto(/Pagas al restaurante\s+\$0\.00[\s\S]*Comida ya pagada/)
        await nav.clic('Tomar pedido 2')
        await nav.esperarTexto(/Pedido 1[\s\S]*Cobrar al cliente\s+\$330\.00[\s\S]*Pedido 2[\s\S]*Cobrar al cliente\s+\$30\.00/)
        await nav.clic('Pedido 2')
        await nav.esperarTexto(/Pagas al restaurante\s+\$0\.00\s+Cobras al cliente\s+\$30\.00\s+Tu ganancia\s+\$27\.00\s+Comida ya pagada/)
        await captura('detalle-anticipado')

        // El pedido normal no cambia.
        await nav.clic('Volver a mis pedidos')
        await nav.esperarTexto(/Mis pedidos[\s\S]*Pedido 1/)
        await nav.clic('Pedido 1')
        const normal = await nav.esperarTexto(/Pagas al restaurante\s+\$300\.00\s+Cobras al cliente\s+\$330\.00/)
        assert.doesNotMatch(normal, /Comida ya pagada/)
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

      'al tercer intento de clave se bloquea: avisa a la plataforma y no ofrece entregar': async () => {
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
        await nav.esperarTexto(/avisa a la plataforma/)
        await captura('clave-bloqueada')
        assert.equal(await nav.evaluar(`() => document.querySelector('#clave-entrega')`), null)
        assert.doesNotMatch(await nav.evaluar('() => document.body.innerText'), /Marcar entregado/)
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

    Object.assign(casos, {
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
