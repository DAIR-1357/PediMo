// Diferencias entre la web y la app instalada (Capacitor). Lo demás es el mismo código.

import { App as AppNativa } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { ORIGEN } from './repartidor/api.js'

const ESPERA_MAXIMA_MS = 15_000

export const esApp = () => Capacitor.isNativePlatform()

/**
 * Dirección pública para los enlaces que se envían a otras personas. Dentro de la app la página vive en
 * https://localhost, que no abre en otro teléfono: ahí se usa VITE_URL_WEB.
 */
export function ubicacionWeb({ app = esApp(), env = import.meta.env, ubicacion = globalThis.location } = {}) {
  return app ? { origin: env.VITE_URL_WEB.replace(/\/+$/, ''), pathname: '/' } : ubicacion
}

/** En la app no hay pestañas: el aviso se abre en el navegador para no perder el formulario. */
export const enlacePrivacidad = () => (esApp() ? `${ubicacionWeb().origin}/#/privacidad` : '#/privacidad')

/** Enlace de descarga, o null si no es una dirección https. */
export function leerEnlaceApp(env) {
  const url = env?.VITE_URL_APP?.trim() ?? ''
  return url.startsWith('https://') ? url : null
}
export const ENLACE_APP = leerEnlaceApp(import.meta.env)

/** versionCode de la app instalada, o null en la web. */
async function leerVersion() {
  return esApp() ? Number((await AppNativa.getInfo()).build) : null
}

/**
 * Lo que el servidor pide a la web y a la app.
 * @returns { soloApp, actualizar, registroAbierto, correoAbierto, googleClienteId } soloApp: la web no muestra pedidos nuevos. actualizar: esta app ya es vieja.
 * registroAbierto: se pueden crear cuentas. correoAbierto: también con correo. googleClienteId: con qué se pide entrar con Google, o null.
 */
export async function consultarPlataforma({ fetch = (...args) => globalThis.fetch(...args), version = leerVersion } = {}) {
  const respuesta = await fetch(ORIGEN + '/api/app', { cache: 'no-store', signal: AbortSignal.timeout(ESPERA_MAXIMA_MS) })
  const { ok, soloApp, versionMinima, registroAbierto, correoAbierto, googleClienteId } = await respuesta.json()
  if (ok !== true) throw new Error('Respuesta inesperada del servidor')
  const instalada = await version()
  return {
    soloApp: soloApp === true && instalada === null,
    actualizar: instalada !== null && instalada < versionMinima,
    registroAbierto: registroAbierto === true,
    correoAbierto: correoAbierto === true,
    googleClienteId: typeof googleClienteId === 'string' ? googleClienteId : null,
  }
}

/** "Atrás" de Android: regresa de pantalla, y en la primera manda la app al fondo en lugar de no hacer nada. */
export function atenderAtras() {
  AppNativa.addListener('backButton', ({ canGoBack }) => (canGoBack ? window.history.back() : AppNativa.minimizeApp()))
}
