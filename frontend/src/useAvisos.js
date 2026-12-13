import { useEffect, useState } from 'react'
import { activarAvisos } from './avisos.js'
import { esApp } from './plataforma.js'

/**
 * Registra el teléfono mientras esté activo: el repartidor, disponible; el cliente, con un pedido en curso.
 * @param vez si cambia se vuelve a registrar, por si antes no hubo señal
 * @returns true si las notificaciones no están permitidas
 */
export function useAvisos(activo, token, guardar, vez = null) {
  const [bloqueados, setBloqueados] = useState(false)
  useEffect(() => {
    if (!esApp() || token === null || !activo) return
    let vigente = true
    activarAvisos(guardar).then(
      (permitidos) => vigente && setBloqueados(!permitidos),
      () => {}, // sin avisos la app sigue sirviendo
    )
    return () => {
      vigente = false
    }
  }, [activo, token, guardar, vez])
  return bloqueados
}
