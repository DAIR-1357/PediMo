// Textos del estado de conexión. Solo describe la cola y el sincronizador: no los cambia.

import { useSyncExternalStore } from 'react'

const cambios = (n) => (n === 1 ? '1 cambio' : `${n} cambios`)

/**
 * Función pura. Devuelve { tipo, texto }, o null si no hay nada que avisar.
 * @param enLinea lo que dice el navegador
 * @param sinConexion el último intento no llegó al servidor. Sigue en true mientras se reintenta.
 * @param pendientes cambios por enviar
 * @param avisando ya había un aviso: la sincronización que lo resuelve se sigue mostrando hasta que termina.
 *   Las de cada minuto, sin cambios, no se anuncian.
 */
export function describirConexion({ enLinea, sinConexion = false, sincronizando = false, pendientes = 0, avisando = false }) {
  if (enLinea && sincronizando && (pendientes > 0 || sinConexion || avisando)) {
    return { tipo: 'enviando', texto: pendientes > 0 ? `Enviando ${cambios(pendientes)}…` : 'Sincronizando…' }
  }
  const porEnviar = pendientes > 0 ? `${cambios(pendientes)} por enviar` : null
  if (!enLinea || sinConexion) return { tipo: 'sin-conexion', texto: ['Sin conexión', porEnviar].filter(Boolean).join(' · ') }
  return porEnviar && { tipo: 'pendiente', texto: porEnviar }
}

function suscribir(avisar) {
  window.addEventListener('online', avisar)
  window.addEventListener('offline', avisar)
  return () => {
    window.removeEventListener('online', avisar)
    window.removeEventListener('offline', avisar)
  }
}

export const useEnLinea = () => useSyncExternalStore(suscribir, () => navigator.onLine)
