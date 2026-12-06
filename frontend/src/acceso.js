// Entrar y salir: /api/sesion. Solo se guarda el token; el PIN y la contraseña nunca.

import { guardarToken } from './admin/sesion.js'
import { ErrorApi, ORIGEN } from './repartidor/api.js'
import { guardarSesion, validarId } from './sesion.js'

const BASE = ORIGEN + '/api/sesion'
const ESPERA_MAXIMA_MS = 15_000
const pedirPorRed = (...args) => globalThis.fetch(...args)

async function pedirToken(fetch, ruta, cuerpo) {
  let respuesta
  let texto
  try {
    respuesta = await fetch(BASE + ruta, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
      body: JSON.stringify(cuerpo),
    })
    texto = await respuesta.text()
  } catch {
    throw new ErrorApi('RED', 'Para entrar necesitas señal. Revisa tu conexión e intenta de nuevo.')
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
  if (!respuesta.ok || typeof datos?.token !== 'string') {
    throw new ErrorApi('SERVIDOR', 'El servidor no respondió bien. Intenta de nuevo en un momento.')
  }
  return datos.token
}

/** Entra con número y PIN, y guarda la sesión. Devuelve { id, token }. */
export async function entrar(rol, numero, pin, { fetch = pedirPorRed, almacenamiento } = {}) {
  const id = validarId(numero)
  if (id === null) throw new Error(`Escribe tu número de ${rol}`)
  const secreto = pin.trim()
  if (secreto === '') throw new Error('Escribe tu PIN')
  const sesion = { id, token: await pedirToken(fetch, '', { rol: rol.toUpperCase(), id, secreto }) }
  guardarSesion(rol, sesion, almacenamiento)
  return sesion
}

/** Entra con la contraseña del administrador y guarda el token. Devuelve el token. */
export async function entrarAdmin(secreto, { fetch = pedirPorRed, almacenamiento } = {}) {
  if (secreto === '') throw new Error('Escribe la contraseña')
  const token = await pedirToken(fetch, '/admin', { secreto })
  guardarToken(token, almacenamiento)
  return token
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
