// Une las pantallas con el almacén y el sincronizador. Usar con key={repartidorId}:
// al cambiar de repartidor se empieza de cero.

import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { crearAlmacen } from './repartidor/almacen.js'
import { crearApi } from './repartidor/api.js'
import { crearSincronizador } from './repartidor/sincronizador.js'

const almacen = crearAlmacen()
const api = crearApi()

export function useRepartidor(repartidorId) {
  const [vista, setVista] = useState(null)
  const [errorLocal, setErrorLocal] = useState(null)
  const [estado, setEstado] = useState({ sincronizando: false, sinConexion: false, error: null })
  const [acciones] = useState(() => {
    const s = crearSincronizador({ almacen, api, leerRepartidorId: () => repartidorId, alCambiar: setEstado })
    return {
      iniciar: s.iniciar,
      sincronizar: s.sincronizar,
      registrarCambio: s.registrarCambio,
      tomarPedido: s.tomarPedido,
      obtenerDisponibles: () => api.obtenerDisponibles(repartidorId),
      obtenerCierre: (dia) => api.obtenerCierre(repartidorId, dia),
      descartarError: (idCambio, motivo) => almacen.descartarError(repartidorId, idCambio, motivo),
      descartarRechazo: (idCambio) => almacen.descartarRechazo(idCambio),
    }
  })

  useEffect(() => {
    // Se vuelve a leer sola cada vez que cambian los datos guardados.
    const suscripcion = liveQuery(() => almacen.leerVista(repartidorId)).subscribe({
      next: setVista,
      error: () => setErrorLocal('No se pudieron leer los datos guardados en el teléfono'),
    })
    const detener = acciones.iniciar()
    return () => {
      suscripcion.unsubscribe()
      detener()
    }
  }, [repartidorId, acciones])

  return { vista, estado, errorLocal, acciones }
}
