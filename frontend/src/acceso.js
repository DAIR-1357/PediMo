// Entrar, salir, crear la cuenta o la contraseña, y pedir incorporarse. Solo se guarda el token; la contraseña nunca.

import { guardarToken } from './admin/sesion.js'
import { esApp } from './plataforma.js'
import { ErrorApi, ORIGEN } from './repartidor/api.js'
import { guardarSesion, guardarUltimoCorreo, validarId } from './sesion.js'

const BASE = ORIGEN + '/api/sesion'
const ESPERA_MAXIMA_MS = 15_000
const ESPERA_FOTOS_MS = 120_000
const pedirPorRed = (...args) => globalThis.fetch(...args)

// El cliente no está aquí: su cuenta es aparte, aunque use el mismo correo.
const ROLES = { REPARTIDOR: 'repartidor', RESTAURANTE: 'restaurante', ADMINISTRADOR: 'administrador', SOLICITANTE: 'solicitante' }

const errorServidor = () => new ErrorApi('SERVIDOR', 'El servidor no respondió bien. Intenta de nuevo en un momento.')

/** Con cuerpo es POST; sin él, GET. Con token, un 401 de la API es ErrorApi 'ACCESO': la sesión ya no sirve. */
async function enviar(fetch, url, cuerpo, sinSenal, { espera = ESPERA_MAXIMA_MS, token = null, metodo = cuerpo ? 'POST' : 'GET' } = {}) {
  let respuesta
  let texto
  try {
    respuesta = await fetch(url, {
      method: metodo,
      cache: 'no-store',
      headers: { ...(cuerpo ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(espera),
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    })
    texto = await respuesta.text()
  } catch {
    throw new ErrorApi('RED', sinSenal)
  }
  let datos = null
  try {
    datos = JSON.parse(texto)
  } catch {
    // Respuesta que no es JSON (proxy, portal cautivo): se trata abajo.
  }
  // 503: el registro está cerrado o no se pudo enviar el código.
  if (((respuesta.status >= 400 && respuesta.status < 500) || respuesta.status === 503) && typeof datos?.error === 'string') {
    throw new ErrorApi(token && respuesta.status === 401 ? 'ACCESO' : 'PETICION', datos.error)
  }
  if (!respuesta.ok || datos?.ok !== true) throw errorServidor()
  return datos
}

/** Devuelve { token, rol, id }. El servidor toma como web a quien no dice su origen. */
async function pedirSesion(fetch, app, cuerpo, ruta = '') {
  const datos = await enviar(fetch, BASE + ruta, app ? { ...cuerpo, origen: 'APP' } : cuerpo, 'Para entrar necesitas señal. Revisa tu conexión e intenta de nuevo.')
  if (typeof datos.token !== 'string') throw errorServidor()
  return datos
}

/** Quita los espacios de un PIN; una contraseña puede llevarlos. */
const limpiarSecreto = (secreto) => (/^\d{6}$/.test(secreto.trim()) ? secreto.trim() : secreto)

function revisarEntrada(correo, secreto) {
  const limpio = correo.trim()
  if (limpio === '') throw new Error('Escribe tu correo')
  if (secreto.trim() === '') throw new Error('Escribe tu contraseña')
  return limpio
}

/**
 * Guarda la sesión donde corresponde a su rol, que lo dice el servidor.
 * @returns 'repartidor' | 'restaurante' | 'administrador' | 'solicitante' | 'cliente'
 */
function guardarEntrada({ token, rol: rolServidor, id, empleadoId }, { paraCliente = false, almacenamiento, almacenamientoAdmin }) {
  const roles = paraCliente ? { CLIENTE: 'cliente' } : ROLES
  const rol = Object.hasOwn(roles, rolServidor) ? roles[rolServidor] : null
  if (rol === null || typeof token !== 'string') throw errorServidor()
  if (rol === 'administrador') {
    guardarToken(token, almacenamientoAdmin)
    return rol
  }
  if (validarId(id) === null) throw errorServidor()
  guardarSesion(rol, { id, token, empleadoId }, almacenamiento)
  return rol
}

/**
 * Entra a la cuenta de trabajo con correo y contraseña, y guarda la sesión.
 * @returns 'repartidor' | 'restaurante' | 'administrador' | 'solicitante'
 */
export async function entrarConCorreo(correo, secreto, { fetch = pedirPorRed, app = esApp(), almacenamiento, almacenamientoAdmin } = {}) {
  const limpio = revisarEntrada(correo, secreto)
  const rol = guardarEntrada(await pedirSesion(fetch, app, { correo: limpio, secreto: limpiarSecreto(secreto) }), { almacenamiento, almacenamientoAdmin })
  if (rol !== 'administrador') guardarUltimoCorreo(limpio, almacenamiento)
  return rol
}

/** Entra a la cuenta de cliente de ese correo y guarda su sesión. */
export async function entrarComoCliente(correo, secreto, { fetch = pedirPorRed, app = esApp(), almacenamiento } = {}) {
  const limpio = revisarEntrada(correo, secreto)
  guardarEntrada(await pedirSesion(fetch, app, { correo: limpio, secreto, como: 'cliente' }), { paraCliente: true, almacenamiento })
  guardarUltimoCorreo(limpio, almacenamiento)
}

/**
 * Entra con la credencial que da Google y guarda la sesión.
 * @param paraCliente cuenta de cliente; si no existe, se crea. @param crear abre la cuenta de quien quiere unirse
 * @returns el rol, como entrarConCorreo, o 'cliente'
 */
export async function entrarConGoogle(
  credencial, { paraCliente = false, crear = false, fetch = pedirPorRed, app = esApp(), almacenamiento, almacenamientoAdmin } = {},
) {
  const cuerpo = { credencial, ...(paraCliente ? { como: 'cliente' } : {}), ...(crear ? { crear } : {}) }
  return guardarEntrada(await pedirSesion(fetch, app, cuerpo, '/google'), { paraCliente, almacenamiento, almacenamientoAdmin })
}

/**
 * Renueva la sesión vencida de un repartidor, restaurante o cliente, y la guarda. Devuelve { id, token }.
 * @param con { secreto } o { credencial } de Google, que debe ser de la misma cuenta
 * @param empleadoId si la sesión es de un empleado del negocio: entra con lo suyo, no con lo del dueño
 */
export async function renovar(rol, id, { secreto, credencial }, { empleadoId, fetch = pedirPorRed, app = esApp(), almacenamiento } = {}) {
  if (credencial === undefined && secreto.trim() === '') throw new Error('Escribe tu contraseña')
  const quien = empleadoId === undefined ? { rol: rol.toUpperCase(), id } : { rol: 'EMPLEADO', id: empleadoId }
  const { token } = credencial === undefined
    ? await pedirSesion(fetch, app, { ...quien, secreto: limpiarSecreto(secreto) })
    : await pedirSesion(fetch, app, { ...quien, credencial }, '/google')
  const sesion = { id, token, ...(empleadoId === undefined ? {} : { empleadoId }) }
  guardarSesion(rol, sesion, almacenamiento)
  return sesion
}

function revisarContrasena(contrasena, repetida) {
  if (contrasena.trim().length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres')
  if (contrasena !== repetida) throw new Error('Las contraseñas no coinciden')
}

/**
 * Con el enlace que llegó por WhatsApp, deja puesto con qué se entra y queda dentro.
 * @param con { credencialGoogle }, o { registro, contrasena, repetida } con el correo ya verificado
 * @returns el rol de la cuenta
 */
export async function activarCuenta(
  token, { credencialGoogle, registro, contrasena, repetida }, { fetch = pedirPorRed, app = esApp(), almacenamiento, almacenamientoAdmin } = {},
) {
  if (credencialGoogle === undefined) revisarContrasena(contrasena, repetida)
  const datos = await enviar(
    fetch, BASE + '/activar',
    { token, ...(credencialGoogle === undefined ? { registro, contrasena } : { credencialGoogle }), ...(app ? { origen: 'APP' } : {}) },
    // Pudo guardarse sin que llegara la respuesta, y el enlace ya estaría gastado.
    'No hay señal. Intenta de nuevo; si dice que el enlace ya no sirve, prueba entrar.',
  )
  return guardarEntrada(datos, { almacenamiento, almacenamientoAdmin })
}

const REGISTRO = ORIGEN + '/api/registro'
const SIN_SENAL = 'No hay señal. Revisa tu conexión e intenta de nuevo.'

/** Pide el código de verificación y recuerda el correo, por si la página se vuelve a cargar. Devuelve el correo. */
export async function pedirCodigo(correo, { fetch = pedirPorRed, almacenamiento } = {}) {
  const limpio = correo.trim()
  if (limpio === '') throw new Error('Escribe tu correo')
  await enviar(fetch, REGISTRO + '/codigo', { correo: limpio }, SIN_SENAL)
  guardarUltimoCorreo(limpio, almacenamiento)
  return limpio
}

/**
 * @param paraCliente verifica para la cuenta de cliente
 * @returns { registro, recuperada } registro: permite crear la contraseña. recuperada: ya tenía cuenta de ese tipo.
 */
export async function verificarCodigo(correo, codigo, { paraCliente = false, fetch = pedirPorRed } = {}) {
  if (codigo.trim() === '') throw new Error('Escribe el código que te llegó por correo')
  const { registro, recuperada } = await enviar(fetch, REGISTRO + '/verificar', { correo, codigo, ...(paraCliente ? { para: 'cliente' } : {}) }, SIN_SENAL)
  if (typeof registro !== 'string') throw errorServidor()
  return { registro, recuperada: recuperada === true }
}

/**
 * Crea la cuenta, o cambia la contraseña de la que ya existe, y guarda su sesión: queda dentro.
 * @param cliente sin él, la cuenta es de trabajo. { nombre } crea la de cliente; {} es para una que ya existe.
 * @returns el rol: una cuenta de trabajo que ya existía puede ser de repartidor, de negocio o de solicitante
 */
export async function crearCuenta(
  registro, contrasena, repetida, { cliente = null, fetch = pedirPorRed, app = esApp(), almacenamiento } = {},
) {
  if (cliente?.nombre !== undefined && cliente.nombre.trim() === '') throw new Error('Escribe tu nombre')
  revisarContrasena(contrasena, repetida)
  const datos = await enviar(
    fetch,
    REGISTRO + (cliente ? '/cliente' : '/cuenta'),
    { registro, contrasena, ...(cliente?.nombre ? { nombre: cliente.nombre.trim() } : {}), ...(app ? { origen: 'APP' } : {}) },
    // Pudo crearse sin que llegara la respuesta.
    'No hay señal. Intenta de nuevo; si dice que se terminó el tiempo, prueba entrar con esa contraseña.',
  )
  return guardarEntrada(datos, { paraCliente: cliente !== null, almacenamiento })
}

/** El solicitante verifica su teléfono con un código de WhatsApp. El cliente lo hace con su propia API (cliente/api.js). */
export const pedirCodigoTelefono = async (token, telefono, { fetch = pedirPorRed } = {}) =>
  void (await enviar(fetch, ORIGEN + '/api/telefono/codigo', { telefono }, SIN_SENAL, { token }))
export const verificarTelefono = async (token, telefono, codigo, { fetch = pedirPorRed } = {}) =>
  void (await enviar(fetch, ORIGEN + '/api/telefono/verificar', { telefono, codigo }, SIN_SENAL, { token }))

/** @returns { telefono, correo, conContrasena, conGoogle, solicitud } telefono: null si falta verificarlo. solicitud: la última enviada, o null */
export async function obtenerSolicitud(token, { fetch = pedirPorRed } = {}) {
  const { ok, ...datos } = await enviar(fetch, ORIGEN + '/api/solicitudes/mia', undefined, SIN_SENAL, { token })
  return ok && datos
}

/** @param datos los de prepararSolicitud, con fotos. Si se repite porque no llegó la respuesta, el servidor no la duplica. */
export async function enviarSolicitud(token, datos, { fetch = pedirPorRed } = {}) {
  const sinSenal = 'No se pudo enviar: necesitas mejor señal. Lo que escribiste sigue aquí; intenta de nuevo.'
  await enviar(fetch, ORIGEN + '/api/solicitudes', datos, sinSenal, { espera: ESPERA_FOTOS_MS, token })
}

/** Elimina la cuenta de solicitante, con su solicitud y sus fotos. @param identidad { contrasena } o { credencialGoogle } */
export async function eliminarSolicitante(token, identidad, { fetch = pedirPorRed } = {}) {
  await enviar(fetch, ORIGEN + '/api/solicitudes/cuenta', identidad, SIN_SENAL, { token, metodo: 'DELETE' })
}

/** Cierra la sesión en el servidor. Sin señal no falla: el token ya se borró del equipo y vence solo. */
export async function salir(token, { fetch = pedirPorRed } = {}) {
  if (!token) return
  try {
    await fetch(BASE, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
      keepalive: true, // se envía aunque se cierre la página
    })
  } catch {
    // Nada que hacer aquí.
  }
}
