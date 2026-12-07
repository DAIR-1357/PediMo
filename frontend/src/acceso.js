// Entrar, salir, crear la contraseña y pedir incorporarse. Solo se guarda el token; la contraseña nunca.

import { guardarToken } from './admin/sesion.js'
import { ErrorApi, ORIGEN } from './repartidor/api.js'
import { guardarSesion, guardarUltimoTelefono, validarId } from './sesion.js'

const BASE = ORIGEN + '/api/sesion'
const ESPERA_MAXIMA_MS = 15_000
const ESPERA_FOTOS_MS = 120_000
const pedirPorRed = (...args) => globalThis.fetch(...args)

const ROLES = { REPARTIDOR: 'repartidor', RESTAURANTE: 'restaurante', ADMINISTRADOR: 'administrador' }

const errorServidor = () => new ErrorApi('SERVIDOR', 'El servidor no respondió bien. Intenta de nuevo en un momento.')

async function enviar(fetch, url, cuerpo, sinSenal, espera = ESPERA_MAXIMA_MS) {
  let respuesta
  let texto
  try {
    respuesta = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(espera),
      body: JSON.stringify(cuerpo),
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
  if (respuesta.status >= 400 && respuesta.status < 500 && typeof datos?.error === 'string') {
    throw new ErrorApi('PETICION', datos.error)
  }
  if (!respuesta.ok || datos?.ok !== true) throw errorServidor()
  return datos
}

/** Devuelve { token, rol, id }. */
async function pedirSesion(fetch, cuerpo) {
  const datos = await enviar(fetch, BASE, cuerpo, 'Para entrar necesitas señal. Revisa tu conexión e intenta de nuevo.')
  if (typeof datos.token !== 'string') throw errorServidor()
  return datos
}

/** Quita los espacios de un PIN de los que se entregaban antes; una contraseña puede llevarlos. */
const limpiarSecreto = (secreto) => (/^\d{6}$/.test(secreto.trim()) ? secreto.trim() : secreto)

/**
 * Entra con teléfono y contraseña, y guarda la sesión donde corresponde a su rol. El rol lo dice el servidor.
 * @returns 'repartidor' | 'restaurante' | 'administrador'
 */
export async function entrarConTelefono(telefono, secreto, { fetch = pedirPorRed, almacenamiento, almacenamientoAdmin } = {}) {
  const numero = telefono.trim()
  if (numero === '') throw new Error('Escribe tu teléfono')
  if (secreto.trim() === '') throw new Error('Escribe tu contraseña')
  const { token, rol: rolServidor, id } = await pedirSesion(fetch, { telefono: numero, secreto: limpiarSecreto(secreto) })
  const rol = Object.hasOwn(ROLES, rolServidor) ? ROLES[rolServidor] : null
  if (rol === 'administrador') {
    guardarToken(token, almacenamientoAdmin)
    return rol
  }
  if (rol === null || validarId(id) === null) throw errorServidor()
  guardarSesion(rol, { id, token }, almacenamiento)
  guardarUltimoTelefono(numero, almacenamiento)
  return rol
}

/** Renueva con la contraseña la sesión vencida de un repartidor o restaurante, y la guarda. Devuelve { id, token }. */
export async function renovar(rol, id, secreto, { fetch = pedirPorRed, almacenamiento } = {}) {
  if (secreto.trim() === '') throw new Error('Escribe tu contraseña')
  const { token } = await pedirSesion(fetch, { rol: rol.toUpperCase(), id, secreto: limpiarSecreto(secreto) })
  const sesion = { id, token }
  guardarSesion(rol, sesion, almacenamiento)
  return sesion
}

/** Guarda la contraseña con el token del enlace de WhatsApp. No entra: solo deja listo el teléfono para hacerlo. */
export async function crearContrasena(token, contrasena, repetida, { fetch = pedirPorRed, almacenamiento } = {}) {
  if (contrasena.trim().length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres')
  if (contrasena !== repetida) throw new Error('Las contraseñas no coinciden')
  const { telefono } = await enviar(
    fetch, BASE + '/activar', { token, contrasena },
    // Pudo guardarse sin que llegara la respuesta, y el enlace ya estaría gastado.
    'No hay señal. Intenta de nuevo; si dice que el enlace ya no sirve, prueba entrar con esa contraseña.',
  )
  if (typeof telefono === 'string') guardarUltimoTelefono(telefono, almacenamiento)
}

/** @param datos los de prepararSolicitud, con fotos. Si se repite porque no llegó la respuesta, el servidor no la duplica. */
export async function enviarSolicitud(datos, { fetch = pedirPorRed } = {}) {
  const sinSenal = 'No se pudo enviar: necesitas mejor señal. Lo que escribiste sigue aquí; intenta de nuevo.'
  await enviar(fetch, ORIGEN + '/api/solicitudes', datos, sinSenal, ESPERA_FOTOS_MS)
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
