// Inicio y cierre de sesión, sin navegador: lo que se pide al servidor y lo que queda guardado.

import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  activarCuenta, crearCuenta, entrarComoCliente, entrarConCorreo, entrarConGoogle, enviarSolicitud, obtenerSolicitud, pedirCodigo, pedirCodigoTelefono, renovar, salir, verificarCodigo, verificarTelefono,
} from '../src/acceso.js'
import { leerToken } from '../src/admin/sesion.js'
import { crearAlmacen } from '../src/repartidor/almacen.js'
import { crearApi } from '../src/repartidor/api.js'
import { crearSincronizador } from '../src/repartidor/sincronizador.js'
import { borrarSesion, guardarSesion, leerSesion, leerUltimoCorreo, vencerSesion } from '../src/sesion.js'

const TOKEN = 't'.repeat(43)
const OTRO_TOKEN = 'u'.repeat(43)

function almacenamiento(inicial = {}) {
  const m = new Map(Object.entries(inicial))
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }
}
const json = (cuerpo, status = 200) => new Response(JSON.stringify(cuerpo), { status })

test('entrarConCorreo: el rol lo dice el servidor, y cada sesión se guarda donde le toca, sin el PIN ni la contraseña', async () => {
  const casos = [
    ['REPARTIDOR', 2, ' 048213 ', '048213'],
    ['RESTAURANTE', 3, '048213', '048213'],
    ['SOLICITANTE', 9, 'mi clave nueva', 'mi clave nueva'],
    ['ADMINISTRADOR', null, ' una contraseña larga ', ' una contraseña larga '], // no se recorta
  ]
  for (const [rolServidor, id, escrito, enviado] of casos) {
    const a = almacenamiento()
    const admin = almacenamiento()
    let llamada
    const fetch = async (url, opciones) => {
      llamada = { url, ...opciones }
      return json({ ok: true, token: TOKEN, expiraEn: 'x', rol: rolServidor, id })
    }
    const rol = await entrarConCorreo(' ana@prueba.test ', escrito, { fetch, almacenamiento: a, almacenamientoAdmin: admin })
    assert.equal(rol, rolServidor.toLowerCase())
    assert.deepEqual([llamada.method, llamada.url], ['POST', '/api/sesion'])
    assert.deepEqual(JSON.parse(llamada.body), { correo: 'ana@prueba.test', secreto: enviado })
    if (rol === 'administrador') {
      assert.equal(leerToken(admin), TOKEN)
      assert.deepEqual([[...admin.m.values()], a.m.size], [[TOKEN], 0]) // ni siquiera su correo
    } else {
      assert.deepEqual(leerSesion(rol, a), { id, token: TOKEN })
      assert.equal(leerUltimoCorreo(a), 'ana@prueba.test')
      assert.equal(leerSesion(rol === 'repartidor' ? 'restaurante' : 'repartidor', a), null)
      assert.equal(admin.m.size, 0)
    }
    assert.ok(![...a.m.values(), ...admin.m.values()].join().includes(enviado))
  }
})

test('entrarConCorreo: con datos incorrectos, sin señal o con una respuesta incompleta no guarda nada', async () => {
  const a = almacenamiento()
  const intentar = (fetch, correo = 'ana@prueba.test', secreto = '048213') =>
    entrarConCorreo(correo, secreto, { fetch, almacenamiento: a, almacenamientoAdmin: a })
  await assert.rejects(intentar(async () => json({ ok: false, error: 'Los datos de acceso no son correctos' }, 401)), { tipo: 'PETICION' })
  await assert.rejects(intentar(async () => { throw new TypeError('x') }), { tipo: 'RED' })
  for (const datos of [{ rol: 'OTRO', id: 1 }, { rol: 'toString', id: 1 }, { id: 1 }, { rol: 'REPARTIDOR', id: null }]) {
    await assert.rejects(intentar(async () => json({ ok: true, token: TOKEN, ...datos })), { tipo: 'SERVIDOR' })
  }
  const nunca = async () => assert.fail('no debe llamar al servidor')
  await assert.rejects(intentar(nunca, '  '), /Escribe tu correo/)
  await assert.rejects(intentar(nunca, 'ana@prueba.test', ''), /Escribe tu contraseña/)
  assert.equal(a.m.size, 0)
})

test('renovar: con PIN correcto guarda el número y el token; el PIN no se guarda', async () => {
  for (const [rol, enApi, otroRol] of [['repartidor', 'REPARTIDOR', 'restaurante'], ['restaurante', 'RESTAURANTE', 'repartidor']]) {
    const a = almacenamiento()
    let llamada
    const fetch = async (url, opciones) => {
      llamada = { url, ...opciones }
      return json({ ok: true, token: TOKEN, expiraEn: '2027-01-05T00:00:00.000Z' })
    }
    assert.deepEqual(await renovar(rol, 2, { secreto: ' 048213 ' }, { fetch, almacenamiento: a }), { id: 2, token: TOKEN })
    assert.deepEqual([llamada.method, llamada.url], ['POST', '/api/sesion'])
    assert.deepEqual(JSON.parse(llamada.body), { rol: enApi, id: 2, secreto: '048213' })
    assert.deepEqual(leerSesion(rol, a), { id: 2, token: TOKEN })
    assert.ok(![...a.m.values()].join().includes('048213'))
    assert.equal(leerSesion(otroRol, a), null) // cada rol tiene su propia sesión
  }
})

test('renovar: con PIN incorrecto o sin señal no guarda nada; valida antes de llamar', async () => {
  const a = almacenamiento()
  const con = (fetch) => ({ fetch, almacenamiento: a })
  await assert.rejects(
    renovar('repartidor', 2, { secreto: '111111' }, con(async () => json({ ok: false, error: 'Los datos de acceso no son correctos' }, 401))),
    { tipo: 'PETICION', message: 'Los datos de acceso no son correctos' },
  )
  await assert.rejects(renovar('repartidor', 2, { secreto: '1' }, con(async () => { throw new TypeError('x') })), { tipo: 'RED' })
  await assert.rejects(renovar('repartidor', 2, { secreto: '1' }, con(async () => new Response('<html>portal</html>'))), { tipo: 'SERVIDOR' })
  await assert.rejects(renovar('repartidor', 2, { secreto: '1' }, con(async () => json({ ok: true }))), { tipo: 'SERVIDOR' })
  const nunca = con(async () => assert.fail('no debe llamar al servidor'))
  await assert.rejects(renovar('repartidor', 2, { secreto: '  ' }, nunca), /Escribe tu contraseña/)
  assert.equal(a.m.size, 0)
})

test('salir: pide cerrar la sesión con su token y no falla sin señal', async () => {
  let llamada
  await salir(TOKEN, { fetch: async (url, opciones) => { llamada = { url, ...opciones }; return json({ ok: true }) } })
  assert.deepEqual([llamada.method, llamada.url, llamada.headers.Authorization], ['DELETE', '/api/sesion', `Bearer ${TOKEN}`])
  await salir(TOKEN, { fetch: async () => { throw new TypeError('Failed to fetch') } })
  await salir(null, { fetch: async () => assert.fail('sin token no hay nada que cerrar') })
})

test('sesión: al vencer conserva el número, y un 401 atrasado no cierra la sesión nueva', () => {
  const a = almacenamiento()
  guardarSesion('repartidor', { id: 2, token: OTRO_TOKEN }, a)
  vencerSesion('repartidor', TOKEN, a)
  assert.deepEqual(leerSesion('repartidor', a), { id: 2, token: OTRO_TOKEN })
  vencerSesion('repartidor', OTRO_TOKEN, a)
  assert.deepEqual(leerSesion('repartidor', a), { id: 2, token: null })
  for (const roto of ['', 'x', 'null', '{}', '{"id":0,"token":"a"}', '{"id":2}']) {
    assert.equal(leerSesion('repartidor', almacenamiento({ 'pedimo.repartidorSesion': roto })), null, roto)
  }
})

test('sesión vencida: la cola y los pedidos siguen en Dexie y se envían al volver a entrar', async () => {
  const a = almacenamiento()
  guardarSesion('repartidor', { id: 2, token: TOKEN }, a)
  let vigente = null // el servidor ya no acepta ninguna sesión
  let avisos = 0
  const enviados = []
  const api = crearApi({
    almacenamiento: a,
    alPerderAcceso: () => { avisos += 1 },
    fetch: async (url, { headers, body }) => {
      if (headers.Authorization !== `Bearer ${vigente}`) return json({ ok: false, error: 'Tu sesión no es válida' }, 401)
      if (!url.endsWith('/sincronizar')) return json({ ok: true, pedidos: [], sincronizadoEn: '2026-12-06T20:00:00.000Z' })
      const { cambios } = JSON.parse(body)
      enviados.push(...cambios.map((c) => c.idCambio))
      return json({ ok: true, resultados: cambios.map((c) => ({ idCambio: c.idCambio, resultado: 'APLICADO' })) })
    },
  })
  const almacen = crearAlmacen('sesion-vencida')
  const s = crearSincronizador({ almacen, api, leerRepartidorId: () => 2 })
  await almacen.reemplazarPedidos(2, [{ id: 7, repartidorId: 2, estado: 'ASIGNADO' }], '2026-12-06T18:00:00.000Z')
  const recogido = await almacen.encolar(2, { pedidoId: 7, a: 'RECOGIDO' })

  await s.sincronizar()
  assert.equal(avisos, 1)
  assert.deepEqual(leerSesion('repartidor', a), { id: 2, token: null })
  let vista = await almacen.leerVista(2)
  assert.deepEqual(vista.pedidos.map((p) => p.id), [7])
  assert.deepEqual(vista.cola.map((c) => [c.idCambio, c.estado]), [[recogido, 'PENDIENTE']])

  // Sin sesión se puede seguir registrando; nada sale del teléfono.
  const entregado = await almacen.encolar(2, { pedidoId: 7, a: 'ENTREGADO', claveEntrega: '1234' })
  await s.sincronizar()
  assert.deepEqual(enviados, [])

  vigente = OTRO_TOKEN
  await renovar('repartidor', 2, { secreto: '048213' }, { almacenamiento: a, fetch: async () => json({ ok: true, token: OTRO_TOKEN, expiraEn: 'x' }) })
  await s.sincronizar()
  assert.deepEqual(enviados, [recogido, entregado])
  vista = await almacen.leerVista(2)
  assert.equal(vista.cola.length, 0)
  await almacen.borrarTodo()
})

test('la cola de un repartidor nunca sale con la sesión de otro', async () => {
  const a = almacenamiento()
  guardarSesion('repartidor', { id: 3, token: TOKEN }, a)
  const api = crearApi({ almacenamiento: a, fetch: async () => assert.fail('no debe llamar al servidor') })
  await assert.rejects(api.enviarCambios(2, [{ idCambio: 'x' }]), { tipo: 'ACCESO' })
  assert.deepEqual(leerSesion('repartidor', a), { id: 3, token: TOKEN })
})

// --- Datos del teléfono al cerrar la sesión ---

const FECHA = '2026-12-06T18:00:00.000Z'
const pedidoDe = (repartidorId, id) => ({ id, repartidorId, estado: 'ASIGNADO', clienteDireccion: 'Calle 2' })

test('cerrar sesión con la cola vacía: borra los pedidos de ese repartidor y no los de otro', async () => {
  const almacen = crearAlmacen('salir-sin-cola')
  await almacen.reemplazarPedidos(2, [pedidoDe(2, 7), pedidoDe(2, 8)], FECHA)
  await almacen.reemplazarPedidos(3, [pedidoDe(3, 9)], FECHA)
  await almacen.encolar(3, { pedidoId: 9, a: 'RECOGIDO' }) // la cola de otro no cuenta
  assert.equal(await almacen.limpiarAlSalir(2), true)
  const vista = await almacen.leerVista(2)
  assert.deepEqual([vista.pedidos, vista.cola, vista.ultimaSincronizacion], [[], [], null])
  const ajena = await almacen.leerVista(3)
  assert.deepEqual([ajena.pedidos.length, ajena.cola.length], [1, 1])
  await almacen.borrarTodo()
})

test('cerrar sesión con cambios en la cola: conserva pedidos y cola hasta sincronizar', async () => {
  const almacen = crearAlmacen('salir-con-cola')
  await almacen.reemplazarPedidos(2, [pedidoDe(2, 7)], FECHA)
  await almacen.encolar(2, { pedidoId: 7, a: 'RECOGIDO' })
  const antes = await almacen.leerVista(2)
  assert.equal(await almacen.limpiarAlSalir(2), false)
  assert.deepEqual(await almacen.leerVista(2), antes)

  // Un cambio con ERROR también se conserva: su dueño todavía no lo ha visto o descartado.
  const [cambio] = await almacen.leerPendientes(2, 1)
  await almacen.guardarResultados([{ cambio, respuesta: { resultado: 'ERROR', error: 'x' } }])
  assert.equal(await almacen.limpiarAlSalir(2), false)

  await almacen.descartarError(2, cambio.idCambio, 'ya no aplica')
  assert.equal(await almacen.limpiarAlSalir(2), true)
  assert.deepEqual((await almacen.leerVista(2)).pedidos, [])
  await almacen.borrarTodo()
})

test('una descarga que llega después de cerrar la sesión no vuelve a guardar los pedidos', async () => {
  const a = almacenamiento()
  guardarSesion('repartidor', { id: 2, token: TOKEN }, a)
  const almacen = crearAlmacen('descarga-tardia')
  let responder
  const api = crearApi({ almacenamiento: a, fetch: () => new Promise((r) => { responder = r }) })
  const s = crearSincronizador({ almacen, api, leerRepartidorId: () => 2 })
  const enCurso = s.sincronizar()
  while (!responder) await new Promise((r) => setTimeout(r, 1))
  borrarSesion('repartidor', a)
  await almacen.limpiarAlSalir(2)
  responder(json({ ok: true, pedidos: [pedidoDe(2, 7)], sincronizadoEn: FECHA }))
  await enCurso
  assert.deepEqual((await almacen.leerVista(2)).pedidos, [])
  await almacen.borrarTodo()
})

test('renovar y entrar: una contraseña conserva sus espacios', async () => {
  const enviados = []
  const opciones = {
    fetch: async (url, { body }) => { enviados.push(JSON.parse(body).secreto); return json({ ok: true, token: TOKEN, rol: 'REPARTIDOR', id: 2 }) },
    almacenamiento: almacenamiento(),
  }
  await renovar('repartidor', 2, { secreto: ' mi clave ' }, opciones)
  await entrarConCorreo('ana@prueba.test', ' mi clave ', opciones)
  assert.deepEqual(enviados, [' mi clave ', ' mi clave '])
})

test('entrarConGoogle: manda la credencial y guarda la sesión donde toca; nunca guarda la credencial', async () => {
  const casos = [
    [{}, { rol: 'REPARTIDOR', id: 2 }, { credencial: 'jwt' }, 'repartidor'],
    [{ crear: true }, { rol: 'SOLICITANTE', id: 9 }, { credencial: 'jwt', crear: true }, 'solicitante'],
    [{ paraCliente: true }, { rol: 'CLIENTE', id: 5 }, { credencial: 'jwt', como: 'cliente' }, 'cliente'],
  ]
  for (const [opciones, respuesta, enviado, rol] of casos) {
    const a = almacenamiento()
    let llamada
    const fetch = async (url, o) => { llamada = [url, JSON.parse(o.body)]; return json({ ok: true, token: TOKEN, ...respuesta }) }
    assert.equal(await entrarConGoogle('jwt', { ...opciones, fetch, app: false, almacenamiento: a }), rol)
    assert.deepEqual(llamada, ['/api/sesion/google', enviado])
    assert.deepEqual(leerSesion(rol, a), { id: respuesta.id, token: TOKEN })
    assert.equal(a.m.size, 1)
  }
  const a = almacenamiento()
  const sinCuenta = async () => json({ ok: false, error: 'No hay una cuenta de trabajo' }, 404)
  await assert.rejects(entrarConGoogle('jwt', { fetch: sinCuenta, almacenamiento: a }), { tipo: 'PETICION' })
  assert.equal(a.m.size, 0)
})

test('renovar con Google: dice de quién es la sesión', async () => {
  const a = almacenamiento()
  let llamada
  const fetch = async (url, o) => { llamada = [url, JSON.parse(o.body)]; return json({ ok: true, token: TOKEN }) }
  await renovar('cliente', 5, { credencial: 'jwt' }, { fetch, app: false, almacenamiento: a })
  assert.deepEqual(llamada, ['/api/sesion/google', { rol: 'CLIENTE', id: 5, credencial: 'jwt' }])
  assert.deepEqual(leerSesion('cliente', a), { id: 5, token: TOKEN })
})

test('activarCuenta: con Google o con contraseña queda dentro, sin guardar la contraseña ni el token del enlace', async () => {
  const clave = { registro: 'reg', contrasena: 'mi clave nueva', repetida: 'mi clave nueva' }
  for (const [con, enviado] of [
    [clave, { token: 'tok', registro: 'reg', contrasena: 'mi clave nueva' }],
    [{ credencialGoogle: 'jwt' }, { token: 'tok', credencialGoogle: 'jwt' }],
  ]) {
    const a = almacenamiento()
    let llamada
    const fetch = async (url, o) => { llamada = [o.method, url, JSON.parse(o.body)]; return json({ ok: true, token: TOKEN, rol: 'RESTAURANTE', id: 3, empleadoId: 8 }) }
    assert.equal(await activarCuenta('tok', con, { fetch, app: false, almacenamiento: a }), 'restaurante')
    assert.deepEqual(llamada, ['POST', '/api/sesion/activar', enviado])
    assert.deepEqual(leerSesion('restaurante', a), { id: 3, token: TOKEN, empleadoId: 8 })
    assert.equal(a.m.size, 1)
  }
  const a = almacenamiento()
  const nunca = { fetch: async () => assert.fail('no debe llamar al servidor'), almacenamiento: a }
  await assert.rejects(activarCuenta('tok', { registro: 'r', contrasena: 'corta', repetida: 'corta' }, nunca), /al menos 8/)
  await assert.rejects(activarCuenta('tok', { ...clave, repetida: 'mi clave nueba' }, nunca), /no coinciden/)
  const con = (fetch) => activarCuenta('tok', clave, { fetch, almacenamiento: a })
  await assert.rejects(con(async () => json({ ok: false, error: 'Este enlace ya no sirve' }, 410)), { tipo: 'PETICION', message: 'Este enlace ya no sirve' })
  await assert.rejects(con(async () => { throw new TypeError('x') }), { tipo: 'RED', message: /prueba entrar/ })
  assert.equal(a.m.size, 0)
})

test('registro: pide el código, lo verifica y crea la cuenta; solo quedan guardados la sesión y el correo', async () => {
  const a = almacenamiento()
  const llamadas = []
  const con = (datos) => ({
    almacenamiento: a,
    fetch: async (url, o) => { llamadas.push([url, JSON.parse(o.body)]); return json({ ok: true, ...datos }) },
  })
  assert.equal(await pedirCodigo(' ana@prueba.test ', con()), 'ana@prueba.test')
  assert.deepEqual(await verificarCodigo('ana@prueba.test', '012345', con({ registro: 'reg', recuperada: false })), { registro: 'reg', recuperada: false })
  assert.equal(await crearCuenta('reg', 'mi clave nueva', 'mi clave nueva', { ...con({ token: TOKEN, rol: 'SOLICITANTE', id: 9 }), app: true }), 'solicitante')
  assert.deepEqual(llamadas, [
    ['/api/registro/codigo', { correo: 'ana@prueba.test' }],
    ['/api/registro/verificar', { correo: 'ana@prueba.test', codigo: '012345' }],
    ['/api/registro/cuenta', { registro: 'reg', contrasena: 'mi clave nueva', origen: 'APP' }],
  ])
  assert.deepEqual(leerSesion('solicitante', a), { id: 9, token: TOKEN })
  assert.equal(a.m.size, 2)

  // Quien olvidó su contraseña entra con el rol que ya tenía.
  const b = almacenamiento()
  const deRepartidor = { fetch: async () => json({ ok: true, token: TOKEN, rol: 'REPARTIDOR', id: 2 }), almacenamiento: b }
  assert.equal(await crearCuenta('reg', 'mi clave nueva', 'mi clave nueva', deRepartidor), 'repartidor')
  assert.deepEqual(leerSesion('repartidor', b), { id: 2, token: TOKEN })

  const nunca = { fetch: async () => assert.fail('no debe llamar al servidor') }
  await assert.rejects(pedirCodigo(' ', nunca), /Escribe tu correo/)
  await assert.rejects(verificarCodigo('ana@prueba.test', '', nunca), /Escribe el código/)
  await assert.rejects(crearCuenta('reg', 'mi clave nueva', 'otra', nunca), /no coinciden/)
  const cerrado = { fetch: async () => json({ ok: false, error: 'Por ahora el registro está cerrado' }, 503) }
  await assert.rejects(pedirCodigo('ana@prueba.test', cerrado), { message: 'Por ahora el registro está cerrado' })
})

test('teléfono del solicitante: pide y comprueba el código con su sesión', async () => {
  const llamadas = []
  const fetch = async (url, o) => { llamadas.push([url, JSON.parse(o.body), o.headers.Authorization]); return json({ ok: true, telefono: '7470000001' }) }
  await pedirCodigoTelefono(TOKEN, '7470000001', { fetch })
  await verificarTelefono(TOKEN, '7470000001', '012345', { fetch })
  assert.deepEqual(llamadas, [
    ['/api/telefono/codigo', { telefono: '7470000001' }, `Bearer ${TOKEN}`],
    ['/api/telefono/verificar', { telefono: '7470000001', codigo: '012345' }, `Bearer ${TOKEN}`],
  ])
})

test('cliente: entra a su cuenta aparte, y una respuesta de otro rol no guarda nada', async () => {
  const a = almacenamiento()
  let cuerpo
  const responder = (datos) => async (url, opciones) => {
    cuerpo = JSON.parse(opciones.body)
    return json({ ok: true, token: TOKEN, ...datos })
  }
  await entrarComoCliente(' ana@prueba.test ', ' clave ', { fetch: responder({ rol: 'CLIENTE', id: 5 }), app: false, almacenamiento: a })
  assert.deepEqual(cuerpo, { correo: 'ana@prueba.test', secreto: ' clave ', como: 'cliente' })
  assert.deepEqual(leerSesion('cliente', a), { id: 5, token: TOKEN })
  assert.equal(leerSesion('repartidor', a), null)
  assert.equal(leerUltimoCorreo(a), 'ana@prueba.test')

  const otro = almacenamiento()
  await assert.rejects(entrarComoCliente('1', 'x', { fetch: responder({ rol: 'REPARTIDOR', id: 2 }), app: false, almacenamiento: otro }))
  assert.equal(otro.m.size, 0)
})

test('cliente: el registro verifica para su cuenta y manda el nombre solo si es nueva', async () => {
  const a = almacenamiento()
  const llamadas = []
  const fetch = async (url, opciones) => {
    llamadas.push([url, JSON.parse(opciones.body)])
    return json({ ok: true, registro: 'r1', recuperada: false, token: TOKEN, rol: 'CLIENTE', id: 5 })
  }
  await verificarCodigo('ana@prueba.test', '123456', { paraCliente: true, fetch })
  await assert.rejects(crearCuenta('r1', 'mi clave nueva', 'mi clave nueva', { cliente: { nombre: ' ' }, fetch, almacenamiento: a }), /Escribe tu nombre/)
  await crearCuenta('r1', 'mi clave nueva', 'mi clave nueva', { cliente: { nombre: ' Ana ' }, fetch, app: false, almacenamiento: a })
  await crearCuenta('r1', 'mi clave nueva', 'mi clave nueva', { cliente: { nombre: undefined }, fetch, app: false, almacenamiento: a })
  assert.deepEqual(llamadas, [
    ['/api/registro/verificar', { correo: 'ana@prueba.test', codigo: '123456', para: 'cliente' }],
    ['/api/registro/cliente', { registro: 'r1', contrasena: 'mi clave nueva', nombre: 'Ana' }],
    ['/api/registro/cliente', { registro: 'r1', contrasena: 'mi clave nueva' }],
  ])
  assert.deepEqual(leerSesion('cliente', a), { id: 5, token: TOKEN })
  assert.equal(leerSesion('solicitante', a), null)
})

test('obtenerSolicitud: usa la sesión, y un 401 de la API avisa que ya no sirve', async () => {
  let llamada
  const fetch = async (url, o) => { llamada = [o.method, url, o.headers.Authorization]; return json({ ok: true, telefono: '1', solicitud: null }) }
  assert.deepEqual(await obtenerSolicitud(TOKEN, { fetch }), { telefono: '1', solicitud: null })
  assert.deepEqual(llamada, ['GET', '/api/solicitudes/mia', `Bearer ${TOKEN}`])
  await assert.rejects(obtenerSolicitud(TOKEN, { fetch: async () => json({ ok: false, error: 'x' }, 401) }), { tipo: 'ACCESO' })
  await assert.rejects(obtenerSolicitud(TOKEN, { fetch: async () => new Response('portal', { status: 401 }) }), { tipo: 'SERVIDOR' })
})

test('enviarSolicitud: manda los datos y muestra el error del servidor', async () => {
  let llamada
  const datos = { tipo: 'REPARTIDOR', nombre: 'Rosa' }
  await enviarSolicitud(TOKEN, datos, { fetch: async (url, o) => { llamada = [url, JSON.parse(o.body), o.headers.Authorization]; return json({ ok: true }, 202) } })
  assert.deepEqual(llamada, ['/api/solicitudes', datos, `Bearer ${TOKEN}`])
  await assert.rejects(enviarSolicitud(TOKEN, datos, { fetch: async () => json({ ok: false, error: 'Falta el nombre' }, 400) }), { message: 'Falta el nombre' })
})

test('empleado: su sesión es la del negocio con empleadoId, y la renueva con su propia cuenta', async () => {
  const guardado = new Map()
  const almacenamiento = { getItem: (k) => guardado.get(k) ?? null, setItem: (k, v) => guardado.set(k, v), removeItem: (k) => guardado.delete(k) }
  const enviados = []
  const fetch = async (_, { body }) => {
    enviados.push(JSON.parse(body))
    return new Response(JSON.stringify({ ok: true, token: `t${enviados.length}`, rol: 'RESTAURANTE', id: 5, empleadoId: 8 }))
  }
  assert.equal(await entrarConCorreo('luis@prueba.test', 'contraseña', { fetch, app: false, almacenamiento }), 'restaurante')
  vencerSesion('restaurante', 't1', almacenamiento)
  assert.deepEqual(leerSesion('restaurante', almacenamiento), { id: 5, token: null, empleadoId: 8 })
  await renovar('restaurante', 5, { secreto: 'contraseña' }, { empleadoId: 8, fetch, app: false, almacenamiento })
  assert.deepEqual(enviados[1], { rol: 'EMPLEADO', id: 8, secreto: 'contraseña' })
  assert.deepEqual(leerSesion('restaurante', almacenamiento), { id: 5, token: 't2', empleadoId: 8 })
})
