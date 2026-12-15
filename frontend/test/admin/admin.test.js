import assert from 'node:assert/strict'
import test from 'node:test'
import { crearApiAdmin } from '../../src/admin/api.js'
import { enlaceAprobada, enlaceRechazo, enlaceWhatsApp } from '../../src/admin/activacion.js'
import { textoAcceso, camposAcceso, camposRepartidor, prepararParametros, prepararProducto, prepararRepartidor, prepararRestaurante, prepararTramos, soloCambios } from '../../src/admin/datos.js'
import { centavosAPesos, dosDecimales, pesosACentavos } from '../../src/admin/montos.js'
import { borrarToken, guardarToken, leerToken } from '../../src/admin/sesion.js'

const json = (cuerpo, status = 200) => async () => new Response(JSON.stringify(cuerpo), { status })

test('prepararParametros: centavos y enteros; rechaza lo que no es un número', () => {
  assert.deepEqual(prepararParametros({ cuota: '5', prioridad: '10', cancelar: '50', tope: '250.50', selfie: '7', alcohol: 'SI', sinRecoger: '30', sinEntregar: '60', pedidos: ' 3 ', minutos: '15', repartidor: '25', espera: '12', compensacion: '35', deuda: '300', metaBono: '100', metaEntregas: '30', referidoBono: '50', referidoEntregas: '20', referidoDias: '30' }), {
    cuotaServicioCentavos: 500, cargoPrioridadCentavos: 1000, cargoCancelacionPorcentaje: 50, topeEfectivoNuevoCentavos: 25050, pedidosParaConfianza: 3, minutosRespuestaNegocio: 15, minutosSinRepartidor: 25, minutosEsperaCliente: 12, diasSelfie: 7, ventaAlcohol: true, minutosSinRecoger: 30, minutosSinEntregar: 60, compensacionPorcentaje: 35, topeDeudaRepartidorCentavos: 30000, bonoMetaCentavos: 10000, metaEntregas: 30, bonoReferidoCentavos: 5000, referidoEntregas: 20, referidoDias: 30,
  })
  for (const mal of [{ cuota: '' }, { prioridad: '' }, { cancelar: '50%' }, { tope: 'x' }, { pedidos: '1.5' }, { minutos: '' }, { selfie: 'x' }, { sinRecoger: '' }, { sinEntregar: 'x' }, { repartidor: 'x' }, { espera: '' }, { compensacion: '35%' }, { deuda: '' }, { metaBono: '' }, { referidoDias: '1.5' }]) {
    assert.throws(() => prepararParametros({ cuota: '5', prioridad: '10', cancelar: '50', tope: '300', selfie: '7', alcohol: 'SI', sinRecoger: '30', sinEntregar: '60', pedidos: '2', minutos: '10', repartidor: '20', espera: '10', compensacion: '0', deuda: '300', metaBono: '100', metaEntregas: '30', referidoBono: '50', referidoEntregas: '20', referidoDias: '30', ...mal }))
  }
})

// --- Sesión ---

test('sesión: guarda, lee y borra el token', () => {
  const m = new Map()
  const a = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }
  assert.equal(leerToken(a), null)
  guardarToken('abc', a)
  assert.equal(leerToken(a), 'abc')
  borrarToken(a)
  assert.equal(m.size, 0)
})

// --- API ---

test('api: manda el token solo en el encabezado, sin caché', async () => {
  const llamadas = []
  const api = crearApiAdmin('secreto', {
    fetch: async (url, opciones) => {
      llamadas.push({ url, ...opciones })
      return new Response(JSON.stringify({ ok: true, tramos: [] }))
    },
  })
  await api.guardarTarifas([{ hastaKm: '1.00', tarifaClienteCentavos: 2000 }])
  await api.obtenerPedidos('2026-12-04')
  const [put, get] = llamadas
  assert.deepEqual([put.method, put.url], ['PUT', '/api/admin/tarifas'])
  assert.deepEqual(JSON.parse(put.body), { tramos: [{ hastaKm: '1.00', tarifaClienteCentavos: 2000 }] })
  assert.deepEqual([get.method, get.url, get.body], ['GET', '/api/admin/pedidos?dia=2026-12-04', undefined])
  for (const l of llamadas) {
    assert.equal(l.headers.Authorization, 'Bearer secreto')
    assert.equal(Object.keys(l.headers).some((h) => /^x-/i.test(h)), false)
    assert.equal(l.cache, 'no-store')
    assert.ok(!`${l.url}${l.body}`.includes('secreto'))
  }
})

test('api: generar el enlace manda el teléfono y devuelve el token del servidor', async () => {
  const llamadas = []
  const fetch = async (url, { method, body }) => {
    llamadas.push([method, url, body])
    return new Response('{"ok":true,"activacion":{"token":"t1"}}')
  }
  const api = crearApiAdmin('t', { fetch })
  assert.deepEqual([await api.generarEnlaceRepartidor(2, '1'), await api.generarEnlaceRestaurante(3, '2')], [{ token: 't1' }, { token: 't1' }])
  assert.deepEqual(llamadas, [
    ['POST', '/api/admin/repartidores/2/activacion', '{"telefono":"1"}'],
    ['POST', '/api/admin/restaurantes/3/activacion', '{"telefono":"2"}'],
  ])
})

test('enlaceWhatsApp: abre el chat de ese número con el enlace completo, y el token va después de #', () => {
  const url = new URL(enlaceWhatsApp({ nombre: 'Ana & Beto', telefono: '7470000001', token: 'ab-_9' }, { origin: 'https://pedimo.mx', pathname: '/' }))
  assert.deepEqual([url.origin, url.pathname, [...url.searchParams.keys()]], ['https://wa.me', '/527470000001', ['text']])
  const mensaje = url.searchParams.get('text')
  assert.match(mensaje, /^Hola, Ana & Beto\./)
  assert.ok(mensaje.includes('https://pedimo.mx/#/activar/ab-_9\n'))
})

test('enlaceRechazo: abre el chat de ese número con el motivo y el enlace para corregir la solicitud', () => {
  const datos = { nombre: 'Ana & Beto', telefono: '7470000001', motivo: ' La INE no se lee & está vencida\nEnvía otra foto #2 ' }
  const url = new URL(enlaceRechazo(datos, { origin: 'https://pedimo.mx', pathname: '/' }))
  assert.deepEqual([url.origin, url.pathname, url.hash, [...url.searchParams.keys()]], ['https://wa.me', '/527470000001', '', ['text']])
  const mensaje = url.searchParams.get('text')
  assert.match(mensaje, /^Hola, Ana & Beto\./)
  assert.ok(mensaje.includes('\n\nMotivo: La INE no se lee & está vencida\nEnvía otra foto #2\n\n'))
  assert.ok(mensaje.endsWith('https://pedimo.mx/#/solicitud'))
})

test('enlaceAprobada: invita a entrar con la cuenta que ya creó, sin ningún token', () => {
  const url = new URL(enlaceAprobada({ nombre: 'Ana', telefono: '7470000001' }, { origin: 'https://pedimo.mx', pathname: '/' }))
  assert.equal(url.pathname, '/527470000001')
  assert.ok(url.searchParams.get('text').endsWith('con Google o con tu correo: https://pedimo.mx/'))
})

test('textoAcceso: sin acceso, con correo o Google, enlace vigente y enlace vencido', () => {
  const ahora = new Date('2026-12-06T18:00:00Z')
  const texto = (enlaceVence, telefonoAcceso = '7470000001', mas = {}) => textoAcceso({ telefonoAcceso, enlaceVence, ...mas }, ahora)
  assert.match(texto(null, null), /Todavía no puede entrar/)
  assert.match(texto(null), /Todavía no puede entrar/) // cuenta anterior, sin correo
  assert.match(texto(null, undefined, { correoAcceso: 'ana@prueba.test' }), /Entra con el correo ana@prueba.test. Su teléfono es 7470000001/)
  assert.match(texto(null, undefined, { correoAcceso: 'ana@prueba.test', conGoogle: true }), /Entra con Google o el correo ana@prueba.test/)
  assert.match(texto('2026-12-07T18:00:00Z'), /Todavía no elige cómo entrar/)
  assert.match(texto('2026-12-06T18:00:00Z'), /ya venció/)
})

test('camposAcceso: propone el teléfono que ya verificó o el de contacto si lleva 10 dígitos', () => {
  const propuesto = (cuenta) => camposAcceso({ telefonoAcceso: null, ...cuenta })[0].inicial
  assert.equal(propuesto({ telefonoAcceso: '7470000001', telefono: '747 999 9999' }), '7470000001')
  assert.equal(propuesto({ telefono: '747 999 9999' }), '7479999999')
  assert.equal(propuesto({ contacto: 'Lupita, 747-999-9999' }), '7479999999')
  assert.equal(propuesto({ contacto: 'Lupita' }), '')
})

test('api: solo un 401 cierra la sesión; cada error trae su tipo y el mensaje del servidor', async () => {
  const casos = [
    [json({ ok: false, error: 'No autorizado' }, 401), 'ACCESO', 1],
    [async () => new Response('<html>', { status: 401 }), 'ACCESO', 1],
    [json({ ok: false, error: 'Tiene 1 pedido(s) sin terminar' }, 409), 'PETICION', 0],
    [json({ ok: false, error: 'Error interno' }, 500), 'SERVIDOR', 0],
    [async () => new Response('<html>portal</html>'), 'SERVIDOR', 0],
    [async () => { throw new TypeError('Failed to fetch') }, 'RED', 0],
  ]
  for (const [fetch, tipo, esperadas] of casos) {
    let perdidas = 0
    const api = crearApiAdmin('t', { fetch, alPerderAcceso: () => { perdidas += 1 } })
    await assert.rejects(api.cambiarEstadoRepartidor(1, { estado: 'SUSPENDIDO', motivo: 'x' }), (e) => {
      assert.equal(e.tipo, tipo)
      if (tipo === 'PETICION') assert.equal(e.message, 'Tiene 1 pedido(s) sin terminar')
      return true
    })
    assert.equal(perdidas, esperadas)
  }
})

// --- Montos ---

test('pesosACentavos: enteros exactos, también donde un decimal fallaría', () => {
  const casos = { 17: 1700, '125.5': 12550, '125.50': 12550, ' $1,250.05 ': 125005, '0.29': 29, '1.15': 115, '4.35': 435, '99999999.99': 9999999999, '1,000,000': 100000000 }
  for (const [texto, centavos] of Object.entries(casos)) assert.equal(pesosACentavos(texto, 'el precio'), centavos, texto)
})

test('pesosACentavos: rechaza lo ambiguo o inválido en lugar de adivinar', () => {
  for (const malo of ['', '12,5', '1.555', '-5', '1e3', 'abc', '.5', '5.', '1,00', '12,34,567', '1 000']) {
    assert.throws(() => pesosACentavos(malo, 'el precio'), /Escribe el precio en pesos/, malo)
  }
})

test('centavosAPesos es el inverso de pesosACentavos', () => {
  for (const [centavos, texto] of [[0, '0'], [5, '0.05'], [1700, '17'], [12550, '125.50'], [9999999999, '99999999.99']]) {
    assert.equal(centavosAPesos(centavos), texto)
    assert.equal(pesosACentavos(texto, 'x'), centavos)
  }
  for (const malo of [1.5, -1, '100']) assert.throws(() => centavosAPesos(malo), TypeError)
})

test('dosDecimales: acepta coma o punto y normaliza', () => {
  for (const [t, r] of [['2', '2.00'], ['2,5', '2.50'], ['02.75', '2.75'], [' 10 ', '10.00']]) assert.equal(dosDecimales(t, 'mal'), r)
  for (const malo of ['', '2.555', '-1', 'abc', '1000']) assert.throws(() => dosDecimales(malo, 'mal'), /^Error: mal$/)
})

// --- Formularios ---

test('prepararRestaurante y prepararRepartidor: limpian y omiten lo opcional vacío', () => {
  const r = { nombre: ' Fonda ', direccion: 'Centro', contacto: '555', comisionPorcentaje: '' }
  assert.deepEqual(prepararRestaurante(r), { nombre: 'Fonda', direccion: 'Centro', contacto: '555' })
  assert.equal(prepararRestaurante({ ...r, comisionPorcentaje: '8,5' }).comisionPorcentaje, '8.50')
  assert.throws(() => prepararRestaurante({ ...r, contacto: ' ' }), /contacto/)

  const p = { nombre: 'Ana', telefono: '555', ine: '', capital: '' }
  assert.deepEqual(prepararRepartidor(p), { nombre: 'Ana', telefono: '555' })
  assert.deepEqual(prepararRepartidor({ ...p, ine: ' ABC ', capital: '800' }), { nombre: 'Ana', telefono: '555', ine: 'ABC', capitalMaximoCentavos: 80000 })
  assert.deepEqual(prepararProducto({ nombre: 'Taco', precio: '15.50' }), { nombre: 'Taco', precioCentavos: 1550 })
  assert.deepEqual(prepararProducto({ nombre: 'Taco', precio: '15.50', descripcion: ' Con piña ', seccion: ' ' }), {
    nombre: 'Taco', precioCentavos: 1550, descripcion: 'Con piña', seccion: null,
  })
  const existencias = (texto) => prepararProducto({ nombre: 'Taco', precio: '1', existencias: texto }).existencias
  assert.deepEqual([existencias(' 12 '), existencias('0'), existencias('')], [12, 0, null])
  for (const malo of ['-1', '1.5', 'diez']) assert.throws(() => existencias(malo), /cuántos quedan/)
})

test('camposRepartidor: al editar, el campo de la INE empieza vacío', () => {
  const ine = camposRepartidor({ nombre: 'Ana', telefono: '5', ineTerminacion: 'XY99', capitalMaximoCentavos: 50000 }).find((c) => c.nombre === 'ine')
  assert.equal(ine.inicial, undefined)
  assert.match(ine.ayuda, /XY99/)
})

test('prepararTramos: centavos enteros y el número del tramo con error', () => {
  assert.deepEqual(prepararTramos([{ km: '1', pesos: '20' }, { km: '1,5', pesos: '$25.00' }]), [
    { hastaKm: '1.00', tarifaClienteCentavos: 2000 },
    { hastaKm: '1.50', tarifaClienteCentavos: 2500 },
  ])
  assert.throws(() => prepararTramos([{ km: '1', pesos: '20' }, { km: '', pesos: '25' }]), /Tramo 2/)
  assert.throws(() => prepararTramos([{ km: '1', pesos: '' }]), /tramo 1/)
})

test('soloCambios: manda solo lo distinto y avisa si no hay nada', () => {
  const actual = { nombre: 'Taco', precioCentavos: 1500, activo: true }
  assert.deepEqual(soloCambios(actual, { nombre: 'Taco', precioCentavos: 1600 }), { precioCentavos: 1600 })
  assert.throws(() => soloCambios(actual, { nombre: 'Taco' }), /No cambiaste/)
})
