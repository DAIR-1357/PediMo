import { useCallback, useState } from 'react'
import { salir } from '../acceso.js'
import { borrarToken, leerToken } from '../admin/sesion.js'
import { borrarSesion, leerSesion } from '../sesion.js'

const leerTodas = () => ({
  administrador: leerToken(),
  restaurante: leerSesion('restaurante'),
  repartidor: leerSesion('repartidor'),
  solicitante: leerSesion('solicitante'),
  cliente: leerSesion('cliente'),
})

/**
 * Sesiones guardadas en este equipo, por rol; null si nadie ha entrado con ese rol.
 * administrador: su token. Los demás: { id, token }, con token null si venció.
 */
export function useSesiones() {
  const [sesiones, setSesiones] = useState(leerTodas)
  // Se leen de nuevo en lugar de suponer que vencieron: otra pestaña pudo entrar o salir.
  const releer = useCallback(() => setSesiones(leerTodas()), [])

  function cerrar(rol) {
    const token = rol === 'administrador' ? leerToken() : leerSesion(rol)?.token
    if (rol === 'administrador') borrarToken()
    else borrarSesion(rol)
    releer()
    salir(token)
  }

  return { sesiones, releer, cerrar }
}
