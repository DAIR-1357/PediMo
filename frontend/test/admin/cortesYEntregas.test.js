import assert from 'node:assert/strict'
import test from 'node:test'
import { crearApiAdmin } from '../../src/admin/api.js'
import { estadoCorte, prepararReclamo, sumarDias } from '../../src/admin/datos.js'
import { consecuencias } from '../../src/admin/cancelaciones.js'
import { enviarEntrega, enviarPago, leerEntregaSinRespuesta, leerPagoSinRespuesta } from '../../src/admin/entregas.js'

function almacen(inicial = []) {
  const m = new Map(inicial)
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }
}
const ENVIO = { idRegistro: 'id-1', montoCentavos: 100 }
const responder = (cuerpo, status = 200) => async () => new Response(JSON.stringify(cuerpo), { status })

test('entrega: guardada o rechazada por la API no deja nada pendiente', async () => {
  const a = almacen()
  const guardada = crearApiAdmin('t', { fetch: responder({ ok: true, repetido: false, entrega: { id: 5 } }, 201) })
  assert.deepEqual(await enviarEntrega(guardada, 7, ENVIO, a), { id: 5 })
  assert.equal(a.m.size, 0)

  const rechazo = crearApiAdmin('t', { fetch: responder({ ok: false, error: 'La entrega supera lo pendiente ($3.00)' }, 409) })
  await assert.rejects(enviarEntrega(rechazo, 7, ENVIO, a), /supera lo pendiente \(\$3\.00\)/)
  assert.equal(a.m.size, 0)
})

test('entrega sin respuesta: queda anotada, por repartidor, y se repite con el mismo idRegistro y monto', async () => {
  const fallas = [
    async () => { throw new TypeError('Failed to fetch') },
    responder({ ok: false, error: 'Error interno' }, 500),
    async () => new Response('<html>portal</html>'),
  ]
  for (const falla of fallas) {
    const a = almacen()
    const enviados = []
    let caida = true
    const api = crearApiAdmin('t', {
      fetch: async (url, opciones) => {
        enviados.push([url, opciones.body])
        return caida ? falla() : new Response(JSON.stringify({ ok: true, repetido: true, entrega: { id: 5 } }))
      },
    })
    await assert.rejects(enviarEntrega(api, 7, ENVIO, a))
    assert.deepEqual(leerEntregaSinRespuesta(7, a), ENVIO)
    assert.equal(leerEntregaSinRespuesta(8, a), null)
    caida = false
    await enviarEntrega(api, 7, leerEntregaSinRespuesta(7, a), a)
    assert.deepEqual(enviados[0], enviados[1])
    assert.equal(leerEntregaSinRespuesta(7, a), null)
  }
})

test('entrega: se anota antes de enviar y lo dañado se ignora', async () => {
  const a = almacen()
  let anotada
  const api = { registrarEntrega: async () => { anotada = leerEntregaSinRespuesta(7, a); return { entrega: {} } } }
  await enviarEntrega(api, 7, ENVIO, a)
  assert.deepEqual(anotada, ENVIO)
  for (const malo of ['{', 'null', '{}', '{"idRegistro":"x","montoCentavos":1.5}']) {
    assert.equal(leerEntregaSinRespuesta(7, almacen([['pedimo.entregaSinRespuesta.7', malo]])), null, malo)
  }
})

test('api: rutas y cuerpos de cortes, reclamos y reportes', async () => {
  const llamadas = []
  const api = crearApiAdmin('t', {
    fetch: async (url, { method, body }) => {
      llamadas.push([method, url.replace('/api/admin', ''), body && JSON.parse(body)])
      return new Response('{"ok":true}')
    },
  })
  await api.obtenerCortes('2026-11-30')
  await api.generarCorte(3, '2026-11-30')
  await api.pagarCorte(9, 'SPEI 1')
  await api.obtenerReclamos('ABIERTO')
  await api.obtenerReclamos('')
  await api.aprobarReclamo(4)
  await api.rechazarReclamo(4, 'Sin evidencia')
  await api.obtenerReporte('2026-11-30', '2026-12-06')
  assert.deepEqual(llamadas, [
    ['GET', '/cortes?semana=2026-11-30', undefined],
    ['POST', '/cortes', { restauranteId: 3, semana: '2026-11-30' }],
    ['POST', '/cortes/9/pagar', { comprobante: 'SPEI 1' }],
    ['GET', '/reclamos?estado=ABIERTO', undefined],
    ['GET', '/reclamos', undefined],
    ['POST', '/reclamos/4/aprobar', undefined],
    ['POST', '/reclamos/4/rechazar', { motivo: 'Sin evidencia' }],
    ['GET', '/reportes?desde=2026-11-30&hasta=2026-12-06', undefined],
  ])
})

test('pago al repartidor sin respuesta: queda anotado con su comprobante, aparte de las entregas', async () => {
  const a = almacen()
  const pago = { ...ENVIO, comprobante: 'SPEI 1' }
  const caida = crearApiAdmin('t', { fetch: async () => { throw new TypeError('Failed to fetch') } })
  await assert.rejects(enviarPago(caida, 7, pago, a), { tipo: 'RED' })
  assert.deepEqual([leerPagoSinRespuesta(7, a), leerPagoSinRespuesta(8, a), leerEntregaSinRespuesta(7, a)], [pago, null, null])
  const api = crearApiAdmin('t', { fetch: responder({ ok: true, repetido: true, pago: { id: 3 } }) })
  assert.deepEqual(await enviarPago(api, 7, pago, a), { id: 3 })
  assert.equal(a.m.size, 0)
})

test('consecuencias: solo dice lo que aplica a cada causa', () => {
  const opcion = { devolucionClienteCentavos: 33000, pagoNegocioCentavos: 27000, pagoRepartidorCentavos: 0, descuentoRepartidorCentavos: 0, perdidaPedimoCentavos: 27000 }
  assert.deepEqual(consecuencias(opcion), [
    'Se le devuelven $330.00 al cliente.',
    'El negocio cobra $270.00 en su corte.',
    'El repartidor no cobra el envío.',
    'Pedimo absorbe $270.00.',
  ])
  assert.deepEqual(consecuencias({ ...opcion, pagoNegocioCentavos: 0, perdidaPedimoCentavos: 0 }, true), [
    'Se le devuelven $330.00 al cliente.',
    'El negocio no cobra el pedido ni paga comisión.',
  ])
  assert.equal(consecuencias(opcion, true).some((c) => c.includes('repartidor')), false, 'al recoger en el local no hubo repartidor')
})

test('estadoCorte: vence al terminar el día del plazo', () => {
  const corte = { estimado: false, estado: 'PENDIENTE', plazoPago: '2026-12-08' }
  assert.equal(estadoCorte(corte, '2026-12-08'), 'Por pagar')
  assert.equal(estadoCorte(corte, '2026-12-09'), 'Plazo vencido')
  assert.equal(estadoCorte({ ...corte, estado: 'PAGADO' }, '2026-12-09'), 'Pagado')
  assert.equal(estadoCorte({ ...corte, estimado: true, estado: null }, '2026-12-09'), 'Estimado')
})

test('sumarDias cruza meses y años', () => {
  assert.equal(sumarDias('2026-12-28', 7), '2027-01-04')
  assert.equal(sumarDias('2026-03-02', -7), '2026-02-23')
})

test('prepararReclamo: centavos enteros y datos obligatorios', () => {
  const v = { motivo: ' Frío ', evidencia: 'Foto', monto: '10.50' }
  assert.deepEqual(prepararReclamo(v), { motivo: 'Frío', evidencia: 'Foto', montoDescontarCentavos: 1050 })
  for (const campo of Object.keys(v)) assert.throws(() => prepararReclamo({ ...v, [campo]: '' }), /Escribe/)
})
