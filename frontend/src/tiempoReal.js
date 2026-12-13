// Escucha los avisos del servidor (backend/src/tiempoReal.js) mientras la pantalla está a la vista.
// El aviso solo dice que algo cambió: cada pantalla repite su consulta.
// Usa fetch y no EventSource, que no permite enviar el token en un encabezado.

import { useEffect } from 'react'
import { ORIGEN } from './repartidor/api.js'
import { esperaReintentoMs } from './repartidor/reglas.js'

/**
 * Se emiten en window. Cambió un pedido propio, la lista de los que se pueden tomar,
 * el repartidor que lleva el pedido mandó su ubicación (solo en las pantallas del cliente), o hay algo nuevo en el chat.
 */
export const EVENTO_PEDIDOS = 'pedimo:pedidos'
export const EVENTO_DISPONIBLES = 'pedimo:disponibles'
export const EVENTO_UBICACION = 'pedimo:ubicacion'
export const EVENTO_CHAT = 'pedimo:chat'
/** Se movió el repartidor que va por un pedido. Solo en las pantallas del negocio. */
export const EVENTO_REPARTIDOR = 'pedimo:repartidor'
/** Un repartidor tocó su botón de emergencia. Solo en el panel del administrador. */
export const EVENTO_EMERGENCIA = 'pedimo:emergencia'
const EVENTOS = { emergencia: EVENTO_EMERGENCIA, pedidos: EVENTO_PEDIDOS, disponibles: EVENTO_DISPONIBLES, ubicacion: EVENTO_UBICACION, chat: EVENTO_CHAT, repartidor: EVENTO_REPARTIDOR }

const SIN_LATIDO_MS = 60_000 // el servidor envía uno cada 25 s
const AGRUPAR_MS = 300
const SIN_ACCESO = [401, 403, 404]

/**
 * Se conecta y reconecta solo. Devuelve cómo detenerlo.
 * @param alAvisar se llama con el nombre del aviso (EVENTOS). También al conectar: algo pudo cambiar mientras no se escuchaba.
 */
export function escucharCambios({
  url,
  token = null,
  alAvisar,
  fetch = (...args) => globalThis.fetch(...args),
  programar = (fn, ms) => setTimeout(fn, ms),
  cancelar = (id) => clearTimeout(id),
}) {
  let control = null // conexión actual
  let reintento = null
  let envio = null
  let fallos = 0
  let terminado = false
  const porAvisar = new Set()

  function avisar(...avisos) {
    avisos.forEach((a) => porAvisar.add(a))
    envio ??= programar(() => {
      envio = null
      const lista = [...porAvisar]
      porAvisar.clear()
      lista.forEach((a) => alAvisar(a))
    }, AGRUPAR_MS)
  }

  /** Lee hasta que se corta. Devuelve false si ya no hay permiso y no tiene caso reintentar. */
  async function leer(propio) {
    let vigia = null
    const vigilar = () => {
      cancelar(vigia)
      vigia = programar(() => propio.abort(), SIN_LATIDO_MS)
    }
    try {
      vigilar()
      const r = await fetch(url, {
        cache: 'no-store',
        headers: token === null ? {} : { Authorization: `Bearer ${token}` },
        signal: propio.signal,
      })
      const tipo = r.headers.get('Content-Type') ?? ''
      if (!r.ok || !tipo.startsWith('text/event-stream')) {
        // Un portal cautivo también responde: solo se acepta el rechazo de la API.
        const rechazado = SIN_ACCESO.includes(r.status) && (await r.json().catch(() => null))?.ok === false
        if (!rechazado) propio.abort()
        return !rechazado
      }
      avisar('pedidos', 'disponibles', 'chat') // la consulta de pedidos ya trae también lo de la ubicación

      const lector = r.body.getReader()
      const texto = new TextDecoder()
      let resto = ''
      let recibidos = 0
      for (;;) {
        const { done, value } = await lector.read()
        if (done || propio.signal.aborted) return true
        vigilar()
        const mensajes = (resto + texto.decode(value, { stream: true })).split('\n\n')
        resto = mensajes.pop()
        for (const m of mensajes) {
          // El primero llega al conectar. Hasta el segundo se sabe que la conexión dura.
          if (++recibidos > 1) fallos = 0
          if (m.startsWith('data: ') && m.slice(6) in EVENTOS) avisar(m.slice(6))
        }
      }
    } catch {
      return true // sin señal, o conexión cortada
    } finally {
      cancelar(vigia)
    }
  }

  async function conectar() {
    cancelar(reintento)
    if (terminado || control || document.visibilityState !== 'visible') return
    const propio = new AbortController()
    control = propio
    const seguir = await leer(propio)
    if (control !== propio) return // se cerró a propósito
    control = null
    if (!seguir) terminado = true // las consultas normales piden volver a entrar
    else reintento = programar(conectar, esperaReintentoMs(fallos++))
  }

  function cerrar() {
    cancelar(reintento)
    const anterior = control
    control = null
    anterior?.abort()
  }

  /** La conexión anterior pudo morir sin avisar: se empieza otra. */
  function reconectar() {
    cerrar()
    fallos = 0
    conectar()
  }

  const alCambiarVista = () => (document.visibilityState === 'visible' ? reconectar() : cerrar())

  window.addEventListener('online', reconectar)
  document.addEventListener('visibilitychange', alCambiarVista)
  conectar()
  return () => {
    terminado = true
    cerrar()
    cancelar(envio)
    window.removeEventListener('online', reconectar)
    document.removeEventListener('visibilitychange', alCambiarVista)
  }
}

/**
 * @param ruta de /api, o null para no escuchar
 * @param token de la sesión; null en el enlace del cliente, que no lleva
 */
export function useTiempoReal(ruta, token = null) {
  useEffect(() => {
    if (ruta === null) return undefined
    return escucharCambios({ url: ORIGEN + ruta, token, alAvisar: (aviso) => window.dispatchEvent(new Event(EVENTOS[aviso])) })
  }, [ruta, token])
}
