// Pedido que ve el cliente con el enlace de WhatsApp, sin cuenta. Nada se guarda en el teléfono.

import { ErrorApi, ORIGEN } from './repartidor/api.js'

const ESPERA_MAXIMA_MS = 15_000

/** Devuelve null si el enlace ya no sirve. */
export async function obtenerPedidoCliente(token, { fetch = (...args) => globalThis.fetch(...args) } = {}) {
  let respuesta
  let datos
  try {
    respuesta = await fetch(`${ORIGEN}/api/cliente/pedidos/${token}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
    })
    datos = await respuesta.json().catch(() => null)
  } catch {
    throw new ErrorApi('RED', 'Sin conexión. Revisa tu señal e intenta de nuevo.')
  }
  if (respuesta.status === 404 && datos?.ok === false) return null
  if (!respuesta.ok || datos?.ok !== true) {
    throw new ErrorApi('SERVIDOR', 'El servidor no respondió bien. Intenta de nuevo en un momento.')
  }
  return datos.pedido
}
