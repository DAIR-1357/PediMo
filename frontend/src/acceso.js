// Entrar, salir, crear la cuenta o la contraseña, y pedir incorporarse. Solo se guarda el token; la contraseña nunca.

import { guardarToken } from './admin/sesion.js'
import { esApp } from './plataforma.js'
import { ErrorApi, ORIGEN } from './repartidor/api.js'
import { guardarSesion, guardarUltimoTelefono, validarId } from './sesion.js'

const BASE = ORIGEN + '/api/sesion'
const ESPERA_MAXIMA_MS = 15_000
const ESPERA_FOTOS_MS = 120_000
const pedirPorRed = (...args) => globalThis.fetch(...args)

// El cliente no está aquí: su cuenta es aparte, aunque use el mismo teléfono (entrarComoCliente).
const ROLES = { REPARTIDOR: 'repartidor', RESTAURANTE: 'restaurante', ADMINISTRADOR: 'administrador', SOLICITANTE: 'solicitante' }

const errorServidor = () => new ErrorApi('SERVIDOR', 'El servidor no respondió bien. Intenta de nuevo en un momento.')

/** Con cuerpo es POST; sin él, GET. Con token, un 401 de la API es ErrorApi 'ACCESO': la sesión ya no sirve. */
async function enviar(fetch, url, cuerpo, sinSenal, { espera = ESPERA_MAXIMA_MS, token = null } = {}) {
  let respuesta
  let texto
  try {
    respuesta = await fetch(url, {
      method: cuerpo ? 'POST' : 'GET',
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
  // 503: el registro está cerrado o WhatsApp no aceptó el código.
  if (((respuesta.status >= 400 && respuesta.status < 500) || respuesta.status === 503) && typeof datos?.error === 'string') {
    throw new ErrorApi(token && respuesta.status === 401 ? 'ACCESO' : 'PETICION', datos.error)
  }
  if (!respuesta.ok || datos?.ok !== true) throw errorServidor()
  return datos
}

/** Devuelve { token, rol, id }. El servidor toma como web a quien no dice su origen. */
async function pedirSesion(fetch, app, cuerpo) {
  const datos = await enviar(fetch, BASE, app ? { ...cuerpo, origen: 'APP' } : cuerpo, 'Para entrar necesitas señal. Revisa tu conexión e intenta de nuevo.')
  if (typeof datos.token !== 'string') throw errorServidor()
  return datos
}

/** Quita los espacios de un PIN de los que se entregaban antes; una contraseña puede llevarlos. */
const limpiarSecreto = (secreto) => (/^\d{6}$/.test(secreto.trim()) ? secreto.trim() : secreto)

/**
 * Entra con teléfono y contraseña, y guarda la sesión donde corresponde a su rol. El rol lo dice el servidor.
 * @returns 'repartidor' | 'restaurante' | 'administrador' | 'solicitante'
 */
export async function entrarConTelefono(telefono, secreto, { fetch = pedirPorRed, app = esApp(), almacenamiento, almacenamientoAdmin } = {}) {
  const numero = telefono.trim()
  if (numero === '') throw new Error('Escribe tu teléfono')
  if (secreto.trim() === '') throw new Error('Escribe tu contraseña')
  const { token, rol: rolServidor, id, empleadoId } = await pedirSesion(fetch, app, { telefono: numero, secreto: limpiarSecreto(secreto) })
  const rol = Object.hasOwn(ROLES, rolServidor) ? ROLES[rolServidor] : null
  if (rol === 'administrador') {
    guardarToken(token, almacenamientoAdmin)
    return rol
  }
  if (rol === null || validarId(id) === null) throw errorServidor()
  guardarSesion(rol, { id, token, empleadoId }, almacenamiento)
  guardarUltimoTelefono(numero, almacenamiento)
  return rol
}

/** Entra a la cuenta de cliente de ese teléfono y guarda su sesión. */
export async function entrarComoCliente(telefono, secreto, { fetch = pedirPorRed, app = esApp(), almacenamiento } = {}) {
  const numero = telefono.trim()
  if (numero === '') throw new Error('Escribe tu teléfono')
  if (secreto.trim() === '') throw new Error('Escribe tu contraseña')
  const { token, rol, id } = await pedirSesion(fetch, app, { telefono: numero, secreto, como: 'cliente' })
  if (rol !== 'CLIENTE' || validarId(id) === null) throw errorServidor()
  guardarSesion('cliente', { id, token }, almacenamiento)
  guardarUltimoTelefono(numero, almacenamiento)
}

/**
 * Renueva con la contraseña la sesión vencida de un repartidor, restaurante o cliente, y la guarda. Devuelve { id, token }.
 * @param empleadoId si la sesión es de un empleado del negocio: la contraseña es la suya, no la del dueño
 */
export async function renovar(rol, id, secreto, { empleadoId, fetch = pedirPorRed, app = esApp(), almacenamiento } = {}) {
  if (secreto.trim() === '') throw new Error('Escribe tu contraseña')
  const quien = empleadoId === undefined ? { rol: rol.toUpperCase(), id } : { rol: 'EMPLEADO', id: empleadoId }
  const { token } = await pedirSesion(fetch, app, { ...quien, secreto: limpiarSecreto(secreto) })
  const sesion = { id, token, ...(empleadoId === undefined ? {} : { empleadoId }) }
  guardarSesion(rol, sesion, almacenamiento)
  return sesion
}

function revisarContrasena(contrasena, repetida) {
  if (contrasena.trim().length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres')
  if (contrasena !== repetida) throw new Error('Las contraseñas no coinciden')
}

/** Guarda la contraseña con el token del enlace de WhatsApp. No entra: solo deja listo el teléfono para hacerlo. */
export async function crearContrasena(token, contrasena, repetida, { fetch = pedirPorRed, almacenamiento } = {}) {
  revisarContrasena(contrasena, repetida)
  const { telefono } = await enviar(
    fetch, BASE + '/activar', { token, contrasena },
    // Pudo guardarse sin que llegara la respuesta, y el enlace ya estaría gastado.
    'No hay señal. Intenta de nuevo; si dice que el enlace ya no sirve, prueba entrar con esa contraseña.',
  )
  if (typeof telefono === 'string') guardarUltimoTelefono(telefono, almacenamiento)
}

const REGISTRO = ORIGEN + '/api/registro'
const SIN_SENAL = 'No hay señal. Revisa tu conexión e intenta de nuevo.'

/** Pide el código de verificación y recuerda el teléfono, por si la página se vuelve a cargar. Devuelve el teléfono. */
export async function pedirCodigo(telefono, { fetch = pedirPorRed, almacenamiento } = {}) {
  const numero = telefono.trim()
  if (numero === '') throw new Error('Escribe tu teléfono')
  await enviar(fetch, REGISTRO + '/codigo', { telefono: numero }, SIN_SENAL)
  guardarUltimoTelefono(numero, almacenamiento)
  return numero
}

/**
 * @param paraCliente verifica para la cuenta de cliente
 * @returns { registro, recuperada } registro: permite crear la contraseña. recuperada: ya tenía cuenta de ese tipo.
 */
export async function verificarCodigo(telefono, codigo, { paraCliente = false, fetch = pedirPorRed } = {}) {
  if (codigo.trim() === '') throw new Error('Escribe el código que te llegó por WhatsApp')
  const { registro, recuperada } = await enviar(fetch, REGISTRO + '/verificar', { telefono, codigo, ...(paraCliente ? { para: 'cliente' } : {}) }, SIN_SENAL)
  if (typeof registro !== 'string') throw errorServidor()
  return { registro, recuperada: recuperada === true }
}

/**
 * Crea la cuenta y guarda su sesión: queda dentro.
 * @param cliente sin él, la cuenta es de solicitante. { nombre } crea la de cliente; {} cambia la contraseña de una que ya existe.
 */
export async function crearCuenta(
  registro, contrasena, repetida, { cliente = null, fetch = pedirPorRed, app = esApp(), almacenamiento } = {},
) {
  if (cliente?.nombre !== undefined && cliente.nombre.trim() === '') throw new Error('Escribe tu nombre')
  revisarContrasena(contrasena, repetida)
  const { token, id } = await enviar(
    fetch,
    REGISTRO + (cliente ? '/cliente' : '/cuenta'),
    { registro, contrasena, ...(cliente?.nombre ? { nombre: cliente.nombre.trim() } : {}), ...(app ? { origen: 'APP' } : {}) },
    // Pudo crearse sin que llegara la respuesta.
    'No hay señal. Intenta de nuevo; si dice que se terminó el tiempo, prueba entrar con esa contraseña.',
  )
  if (typeof token !== 'string' || validarId(id) === null) throw errorServidor()
  guardarSesion(cliente ? 'cliente' : 'solicitante', { id, token }, almacenamiento)
}

/** @returns { telefono, solicitud } solicitud: la última enviada, o null */
export async function obtenerSolicitud(token, { fetch = pedirPorRed } = {}) {
  const { telefono, solicitud } = await enviar(fetch, ORIGEN + '/api/solicitudes/mia', undefined, SIN_SENAL, { token })
  return { telefono, solicitud }
}

/** @param datos los de prepararSolicitud, con fotos. Si se repite porque no llegó la respuesta, el servidor no la duplica. */
export async function enviarSolicitud(token, datos, { fetch = pedirPorRed } = {}) {
  const sinSenal = 'No se pudo enviar: necesitas mejor señal. Lo que escribiste sigue aquí; intenta de nuevo.'
  await enviar(fetch, ORIGEN + '/api/solicitudes', datos, sinSenal, { espera: ESPERA_FOTOS_MS, token })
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
