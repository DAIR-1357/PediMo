import assert from 'node:assert/strict'
import test from 'node:test'
import { compartirUbicacion, ESPERA_SIN_PEDIDO_MS, INTERVALO_ENVIO_MS } from '../../src/repartidor/ubicacion.js'

/** GPS y reloj simulados. */
function preparar({ respuestas = [] } = {}) {
  const p = { enviados: [], programados: [], negado: 0, detenidoGps: false }
  let alPunto
  let alError
  const enviar = async (punto) => {
    p.enviados.push(punto)
    const r = respuestas.shift() ?? { compartir: true }
    if (r instanceof Error) throw r
    return r
  }
  const detener = compartirUbicacion({
    enviar,
    alNegar: () => p.negado++,
    observar: (a, e) => {
      alPunto = a
      alError = e
      return () => { p.detenidoGps = true }
    },
    programar: (fn, ms) => {
      p.programados.push({ fn, ms })
      return p.programados.length
    },
    cancelar: () => {},
  })
  const esperar = () => new Promise((r) => setTimeout(r, 0))
  return {
    p,
    detener,
    gps: (latitude, longitude, accuracy = 10) => alPunto({ coords: { latitude, longitude, accuracy } }),
    falla: (code) => alError({ code }),
    async siguiente() {
      p.programados.shift().fn()
      await esperar()
    },
    esperar,
  }
}

test('manda el primer punto al momento y luego el último cada 15 s, aunque no se mueva', async () => {
  const s = preparar()
  s.gps(17.67, -99.38, 12.5)
  await s.esperar()
  assert.deepEqual(s.p.enviados, [{ latitud: 17.67, longitud: -99.38, precision: 12.5 }])
  assert.equal(s.p.programados[0].ms, INTERVALO_ENVIO_MS)

  s.gps(17.68, -99.38) // llega antes de los 15 s: espera su turno
  s.gps(17.69, -99.38)
  await s.esperar()
  assert.equal(s.p.enviados.length, 1)

  await s.siguiente()
  assert.equal(s.p.enviados[1].latitud, 17.69)
  await s.siguiente()
  assert.equal(s.p.enviados.length, 3)
  assert.equal(s.p.enviados[2].latitud, 17.69)
})

test('sin pedido para el servidor espera un minuto; sin señal sigue intentando', async () => {
  const s = preparar({ respuestas: [{ compartir: false }, new Error('sin señal'), { compartir: true }] })
  s.gps(17.67, -99.38)
  await s.esperar()
  assert.equal(s.p.programados[0].ms, ESPERA_SIN_PEDIDO_MS)
  await s.siguiente()
  assert.equal(s.p.programados[0].ms, INTERVALO_ENVIO_MS)
  await s.siguiente()
  assert.equal(s.p.enviados.length, 3)
})

test('sin permiso avisa una vez y apaga el GPS; detener no deja envíos pendientes', async () => {
  const s = preparar()
  s.falla(1)
  assert.equal(s.p.negado, 1)
  assert.equal(s.p.detenidoGps, true)

  const t = preparar()
  t.falla(3) // tardó: no es falta de permiso
  assert.equal(t.p.negado, 0)
  t.gps(17.67, -99.38)
  await t.esperar()
  t.detener()
  assert.equal(t.p.detenidoGps, true)
  await t.siguiente()
  assert.equal(t.p.enviados.length, 1)
})
