import { useCallback, useState } from 'react'
import { salir } from '../acceso.js'
import { borrarSesion, leerSesion } from '../sesion.js'

/** Sesión del repartidor o del restaurante: null si nadie ha entrado; con token null si venció. */
export function useSesion(rol) {
  const [sesion, setSesion] = useState(() => leerSesion(rol))
  // Se lee de nuevo en lugar de suponer que venció: otra pestaña pudo entrar o salir.
  const releer = useCallback(() => setSesion(leerSesion(rol)), [rol])

  function cerrar() {
    const token = leerSesion(rol)?.token
    borrarSesion(rol)
    setSesion(null)
    salir(token)
  }

  return { sesion, releer, cerrar }
}
