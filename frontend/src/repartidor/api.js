// Llamadas a /api/repartidor. Todo fallo se convierte en ErrorApi para decidir si se reintenta.

import { encabezadosIdentidad } from './identidad.js'

// Vacío por defecto: mismo origen que la página. Node (pruebas) no tiene import.meta.env.
const ORIGEN = import.meta.env?.VITE_API_URL ?? globalThis.process?.env?.VITE_API_URL ?? ''
const BASE = ORIGEN + '/api/repartidor'
const ESPERA_MAXIMA_MS = 15_000

/**
 * tipo:
 * - RED: no hubo respuesta (sin señal o tiempo agotado).
 * - SERVIDOR: fallo pasajero o respuesta que no es la de la API.
 * - PETICION: el servidor no aceptó la petición (por ejemplo, repartidor suspendido).
 */
export class ErrorApi extends Error {
  constructor(tipo, mensaje) {
    super(mensaje)
    this.name = 'ErrorApi'
    this.tipo = tipo
  }
}

function esPasajero(status) {
  return status >= 500 || status === 408 || status === 429
}

export function crearApi({ fetch = (...args) => globalThis.fetch(...args) } = {}) {
  async function pedir(repartidorId, ruta, cuerpo) {
    const opciones = {
      method: cuerpo ? 'POST' : 'GET',
      cache: 'no-store',
      headers: {
        ...encabezadosIdentidad(repartidorId),
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      },
      signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    }

    let respuesta
    let texto
    try {
      respuesta = await fetch(BASE + ruta, opciones)
      texto = await respuesta.text() // la señal también puede caerse a media respuesta
    } catch {
      throw new ErrorApi('RED', 'Sin conexión con el servidor')
    }

    let datos = null
    try {
      datos = JSON.parse(texto)
    } catch {
      // Respuesta que no es JSON (proxy, portal cautivo): se trata abajo.
    }
    if (!respuesta.ok) {
      const tipo = esPasajero(respuesta.status) ? 'SERVIDOR' : 'PETICION'
      throw new ErrorApi(tipo, datos?.error || `El servidor respondió ${respuesta.status}`)
    }
    if (datos?.ok !== true) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
    return datos
  }

  return {
    async obtenerPedidos(repartidorId) {
      const datos = await pedir(repartidorId, '/pedidos')
      if (!Array.isArray(datos.pedidos)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return { pedidos: datos.pedidos, sincronizadoEn: datos.sincronizadoEn }
    },
    async obtenerDisponibles(repartidorId) {
      const datos = await pedir(repartidorId, '/pedidos/disponibles')
      if (!Array.isArray(datos.pedidos)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos.pedidos
    },
    async tomarPedido(repartidorId, pedidoId) {
      const datos = await pedir(repartidorId, `/pedidos/${pedidoId}/tomar`, {})
      if (!datos.pedido) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos.pedido
    },
    async obtenerCierre(repartidorId, dia) {
      const datos = await pedir(repartidorId, `/cierre?dia=${encodeURIComponent(dia)}`)
      for (const monto of ['efectivoAEntregar', 'ganancias', 'totalCobrado']) {
        if (!Number.isSafeInteger(datos[monto]?.centavos)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      }
      return datos
    },
    async enviarCambios(repartidorId, cambios) {
      const datos = await pedir(repartidorId, '/sincronizar', { cambios })
      if (!Array.isArray(datos.resultados)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos.resultados
    },
  }
}
