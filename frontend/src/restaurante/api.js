// Llamadas a /api/restaurante. Necesitan señal: no hay cola ni datos guardados en el teléfono.

import { ErrorApi } from '../repartidor/api.js'
import { encabezadosIdentidad } from './identidad.js'

const BASE = (import.meta.env?.VITE_API_URL ?? '') + '/api/restaurante'
const ESPERA_MAXIMA_MS = 15_000

export function crearApiRestaurante(restauranteId, { fetch = (...args) => globalThis.fetch(...args) } = {}) {
  async function pedir(ruta, cuerpo) {
    let respuesta
    let texto
    try {
      respuesta = await fetch(BASE + ruta, {
        method: cuerpo ? 'POST' : 'GET',
        cache: 'no-store',
        headers: {
          ...encabezadosIdentidad(restauranteId),
          ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        },
        signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      })
      texto = await respuesta.text()
    } catch {
      throw new ErrorApi('RED', 'Sin conexión con el servidor. Revisa tu señal e intenta de nuevo.')
    }

    let datos = null
    try {
      datos = JSON.parse(texto)
    } catch {
      // Respuesta que no es JSON (proxy, portal cautivo): se trata abajo.
    }
    // PETICION solo si lo dijo la API: únicamente entonces se sabe que no se guardó nada.
    if (respuesta.status >= 400 && respuesta.status < 500 && typeof datos?.error === 'string') {
      throw new ErrorApi('PETICION', datos.error)
    }
    if (!respuesta.ok || datos?.ok !== true) {
      throw new ErrorApi('SERVIDOR', 'El servidor no respondió bien. Intenta de nuevo en un momento.')
    }
    return datos
  }

  return {
    obtenerMenu: async () => (await pedir('/menu')).productos,
    cotizar: ({ dia, distanciaKm, productos }) => pedir('/pedidos/cotizar', { dia, distanciaKm, productos }),
    registrarPedido: async (registro) => (await pedir('/pedidos', registro)).pedido,
    obtenerPedidos: async (dia) => (await pedir(`/pedidos?dia=${encodeURIComponent(dia)}`)).pedidos,
    obtenerPedido: async (id) => (await pedir(`/pedidos/${id}`)).pedido,
    cancelarPedido: (id, motivo) => pedir(`/pedidos/${id}/cancelar`, { motivo }),
    obtenerVentas: (dia) => pedir(`/ventas?dia=${encodeURIComponent(dia)}`),
    obtenerCorte: (semana) => pedir(`/corte?semana=${encodeURIComponent(semana)}`),
    obtenerReclamos: async () => (await pedir('/reclamos')).reclamos,
  }
}
