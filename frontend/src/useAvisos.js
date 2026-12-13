import { useEffect, useState } from 'react'
import { activarAvisos } from './avisos.js'
import { esApp } from './plataforma.js'

/**
 * Registra el teléfono mientras el repartidor está disponible: al activarse, al abrir la app y al volver a entrar.
 * @param disponibilidad respuesta del servidor; cada consulta nueva vuelve a registrar, por si antes no hubo señal
 * @returns true si las notificaciones no están permitidas
 */
export function useAvisos(disponibilidad, token, guardar) {
  const [bloqueados, setBloqueados] = useState(false)
  useEffect(() => {
    if (!esApp() || token === null || !disponibilidad?.disponibleHasta) return
    let vigente = true
    activarAvisos(guardar).then(
      (permitidos) => vigente && setBloqueados(!permitidos),
      () => {}, // sin avisos la app sigue sirviendo
    )
    return () => {
      vigente = false
    }
  }, [disponibilidad, token, guardar])
  return bloqueados
}
