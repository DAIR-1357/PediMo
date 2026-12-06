import { createContext, useContext } from 'react'

/** true mientras los datos en pantalla pueden ser viejos. Fuera de un ConConsulta es false: no bloquea nada. */
export const Bloqueo = createContext(false)
export const useBloqueo = () => useContext(Bloqueo)
