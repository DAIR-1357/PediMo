// Llamadas a /api/admin. Necesitan señal: no hay cola ni datos guardados en el equipo.

import { ErrorApi } from '../repartidor/api.js'

const BASE = (import.meta.env?.VITE_API_URL ?? '') + '/api/admin'
const ESPERA_MAXIMA_MS = 15_000

/** alPerderAcceso se llama con cada 401: la sesión ya no sirve. */
export function crearApiAdmin(token, { alPerderAcceso = () => {}, fetch = (...args) => globalThis.fetch(...args) } = {}) {
  async function pedir(metodo, ruta, cuerpo) {
    let respuesta
    let texto
    try {
      respuesta = await fetch(BASE + ruta, {
        method: metodo,
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
        signal: AbortSignal.timeout(ESPERA_MAXIMA_MS),
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      })
      texto = await respuesta.text()
    } catch {
      throw new ErrorApi('RED', 'Sin conexión con el servidor. Revisa tu señal e intenta de nuevo.')
    }

    if (respuesta.status === 401) {
      alPerderAcceso()
      throw new ErrorApi('ACCESO', 'Tu sesión venció. Vuelve a entrar.')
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
    if (!respuesta.ok || datos?.ok !== true) {
      throw new ErrorApi('SERVIDOR', 'El servidor no respondió bien. Intenta de nuevo en un momento.')
    }
    return datos
  }

  return {
    obtenerPedidos: (dia) => pedir('GET', `/pedidos?dia=${encodeURIComponent(dia)}`),
    desbloquearPedido: (id) => pedir('POST', `/pedidos/${id}/desbloquear`),
    verClave: async (id, motivo) => (await pedir('POST', `/pedidos/${id}/clave`, { motivo })).claveEntrega,

    obtenerRestaurantes: async () => (await pedir('GET', '/restaurantes')).restaurantes,
    crearRestaurante: async (datos) => (await pedir('POST', '/restaurantes', datos)).restaurante,
    editarRestaurante: (id, cambios) => pedir('PATCH', `/restaurantes/${id}`, cambios),
    cambiarEstadoRestaurante: (id, cambio) => pedir('POST', `/restaurantes/${id}/estado`, cambio),
    obtenerMenu: (id) => pedir('GET', `/restaurantes/${id}/menu`),

    obtenerRepartidores: async () => (await pedir('GET', '/repartidores')).repartidores,
    crearRepartidor: async (datos) => (await pedir('POST', '/repartidores', datos)).repartidor,
    editarRepartidor: (id, cambios) => pedir('PATCH', `/repartidores/${id}`, cambios),
    cambiarEstadoRepartidor: (id, cambio) => pedir('POST', `/repartidores/${id}/estado`, cambio),

    generarEnlaceRepartidor: async (id, telefono) => (await pedir('POST', `/repartidores/${id}/activacion`, { telefono })).activacion,
    generarEnlaceRestaurante: async (id, telefono) => (await pedir('POST', `/restaurantes/${id}/activacion`, { telefono })).activacion,

    obtenerSolicitudes: async () => (await pedir('GET', '/solicitudes')).solicitudes,
    aprobarSolicitud: (id, datos) => pedir('POST', `/solicitudes/${id}/aprobar`, datos),
    rechazarSolicitud: (id, motivo) => pedir('POST', `/solicitudes/${id}/rechazar`, { motivo }),
    obtenerRechazadas: async () => (await pedir('GET', '/solicitudes/rechazadas')).solicitudes,
    marcarAvisoRechazo: (id, avisado) => pedir('POST', `/solicitudes/${id}/aviso`, { avisado }),

    obtenerFoto: async ({ id }) => (await pedir('GET', `/fotos/${id}`)).imagen,

    obtenerCuenta: (id) => pedir('GET', `/repartidores/${id}/cuenta`),
    registrarEntrega: (id, entrega) => pedir('POST', `/repartidores/${id}/entregas`, entrega),

    obtenerCortes: async (semana) => (await pedir('GET', `/cortes?semana=${encodeURIComponent(semana)}`)).cortes,
    generarCorte: (restauranteId, semana) => pedir('POST', '/cortes', { restauranteId, semana }),
    pagarCorte: (id, comprobante) => pedir('POST', `/cortes/${id}/pagar`, { comprobante }),

    obtenerReclamos: async (estado) => (await pedir('GET', `/reclamos${estado ? `?estado=${estado}` : ''}`)).reclamos,
    crearReclamo: (datos) => pedir('POST', '/reclamos', datos),
    aprobarReclamo: (id) => pedir('POST', `/reclamos/${id}/aprobar`),
    rechazarReclamo: (id, motivo) => pedir('POST', `/reclamos/${id}/rechazar`, { motivo }),

    obtenerReporte: (desde, hasta) => pedir('GET', `/reportes?${new URLSearchParams({ desde, hasta })}`),

    obtenerTarifas: () => pedir('GET', '/tarifas'),
    guardarTarifas: (tramos) => pedir('PUT', '/tarifas', { tramos }),
  }
}
