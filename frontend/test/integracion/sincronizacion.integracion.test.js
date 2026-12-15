// Integración: lógica del repartidor (api, almacén y sincronizador) contra el backend real en pedimo_test.
// Ejecutar con: npm run test:integracion

import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import process from 'node:process'
import test from 'node:test'
import { conServidores, darPin, PIN, URL_API } from './arnes.js'

async function flujo(prisma, ayudantes) {
  const { crearPedidoEjemplo, crearPedido, CLAVE_PRUEBA } = ayudantes
  const { restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: 'ASIGNADO', asignado: true })
  const otro = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: 'RECOGIDO' })

  await darPin(prisma, { repartidorId: repartidor.id })

  // api.js lee la URL al cargarse.
  process.env.VITE_API_URL = URL_API
  const { crearApi } = await import('../../src/repartidor/api.js')
  const { crearAlmacen } = await import('../../src/repartidor/almacen.js')
  const { crearSincronizador } = await import('../../src/repartidor/sincronizador.js')
  const { aCambioApi } = await import('../../src/repartidor/reglas.js')
  const { renovar } = await import('../../src/acceso.js')
  const m = new Map()
  const almacenamiento = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }
  await renovar('repartidor', repartidor.id, { secreto: PIN }, { almacenamiento })
  const api = crearApi({ almacenamiento })
  const almacen = crearAlmacen('integracion')
  const s = crearSincronizador({ almacen, api, leerRepartidorId: () => repartidor.id })
  const sincronizar = async () => {
    await s.sincronizar()
    assert.deepEqual(s.leerEstado(), { sincronizando: false, sinConexion: false, error: null })
    return almacen.leerVista(repartidor.id)
  }

  // 1. Carga los pedidos asignados y guarda la fecha.
  const inicio = Date.now()
  let vista = await sincronizar()
  assert.deepEqual(vista.pedidos.map((p) => [p.id, p.estado]), [[pedido.id, 'ASIGNADO'], [otro.id, 'RECOGIDO']])
  assert.equal(vista.pedidos[0].totalCobrarCentavos, 33000)
  assert.ok(Math.abs(Date.parse(vista.ultimaSincronizacion) - inicio) < 60_000)

  // 2. Entrega con clave correcta. El servidor exige pasar por RECOGIDO: van los dos en el mismo lote.
  await almacen.encolar(repartidor.id, { pedidoId: pedido.id, a: 'RECOGIDO' })
  const idEntrega = await almacen.encolar(repartidor.id, { pedidoId: pedido.id, a: 'ENTREGADO', claveEntrega: CLAVE_PRUEBA })
  const entrega = (await almacen.leerPendientes(repartidor.id, 20)).find((c) => c.idCambio === idEntrega)
  vista = await sincronizar()
  assert.equal(vista.cola.length, 0)
  assert.equal(vista.rechazos.length, 0)
  assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).estado, 'ENTREGADO')
  assert.equal((await prisma.cambioSincronizado.findUnique({ where: { idCambio: idEntrega } })).resultado, 'APLICADO')

  // 3. Clave incorrecta: sale de la cola y queda la razón.
  const idMala = await almacen.encolar(repartidor.id, { pedidoId: otro.id, a: 'ENTREGADO', claveEntrega: 'OTRA' })
  vista = await sincronizar()
  assert.equal(vista.cola.length, 0)
  assert.deepEqual(vista.rechazos.map((r) => [r.idCambio, r.razon]), [[idMala, 'clave incorrecta']])
  assert.equal((await prisma.cambioSincronizado.findUnique({ where: { idCambio: idMala } })).resultado, 'RECHAZADO')
  const rechazado = await prisma.pedido.findUnique({ where: { id: otro.id } })
  assert.deepEqual([rechazado.estado, rechazado.intentosClave], ['RECOGIDO', 1])

  // 4. Reenvío del mismo idCambio: devuelve lo guardado y no escribe nada.
  const contar = () => Promise.all([prisma.cambioSincronizado.count(), prisma.auditoria.count()])
  const antes = await contar()
  const [repetido] = await api.enviarCambios(repartidor.id, [aCambioApi(entrega)])
  assert.deepEqual([repetido.idCambio, repetido.resultado, repetido.repetido], [idEntrega, 'APLICADO', true])
  assert.deepEqual(await contar(), antes)

  await almacen.borrarTodo()
}

test('el repartidor sincroniza contra el backend real', (t) => conServidores(t, flujo))
