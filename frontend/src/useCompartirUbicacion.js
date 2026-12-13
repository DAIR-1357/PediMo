// Comparte la ubicación del repartidor desde que toma un pedido hasta que lo entrega. Ver repartidor/ubicacion.js.

import { useEffect, useState } from 'react'
import { compartirUbicacion } from './repartidor/ubicacion.js'

/**
 * @param activo true si tiene algún pedido ASIGNADO o RECOGIDO y tiene sesión
 * @param enviar estable: (punto) => Promise<{compartir}>
 * @returns { negado } true si el teléfono no dio permiso de ubicación
 */
export function useCompartirUbicacion(activo, enviar) {
  const [negado, setNegado] = useState(false)
  useEffect(() => {
    if (!activo) return undefined
    return compartirUbicacion({ enviar, alNegar: () => setNegado(true) })
  }, [activo, enviar])
  return { negado: activo && negado }
}
