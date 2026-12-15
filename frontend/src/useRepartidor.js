// Une las pantallas con el almacén y el sincronizador. Usar con key={repartidorId}:
// al cambiar de repartidor se empieza de cero.

import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { crearAlmacen } from './repartidor/almacen.js'
import { crearApi } from './repartidor/api.js'
import { crearSincronizador } from './repartidor/sincronizador.js'

const almacen = crearAlmacen()

/** alPerderAcceso debe ser estable: se usa la primera que se recibe. */
export function useRepartidor(repartidorId, alPerderAcceso) {
  const [vista, setVista] = useState(null)
  const [errorLocal, setErrorLocal] = useState(null)
  const [estado, setEstado] = useState({ sincronizando: false, sinConexion: false, error: null })
  const [acciones] = useState(() => {
    const api = crearApi({ alPerderAcceso })
    const s = crearSincronizador({ almacen, api, leerRepartidorId: () => repartidorId, alCambiar: setEstado })
    return {
      iniciar: s.iniciar,
      sincronizar: s.sincronizar,
      registrarCambio: s.registrarCambio,
      tomarPedido: s.tomarPedido,
      confirmarPedido: s.confirmarPedido,
      avisarEspera: s.avisarEspera,
      avisarEmergencia: (punto) => api.avisarEmergencia(repartidorId, punto),
      obtenerDisponibilidad: () => api.obtenerDisponibilidad(repartidorId),
      cambiarDisponibilidad: (disponible) => api.cambiarDisponibilidad(repartidorId, disponible),
      cambiarAutomatico: (activo) => api.cambiarAutomatico(repartidorId, activo),
      obtenerDemanda: () => api.obtenerDemanda(repartidorId),
      obtenerSeguro: () => api.obtenerSeguro(repartidorId),
      guardarTokenPush: (token) => api.guardarTokenPush(repartidorId, token),
      obtenerDisponibles: () => api.obtenerDisponibles(repartidorId),
      obtenerCierre: (dia) => api.obtenerCierre(repartidorId, dia),
      obtenerGanancias: (semana) => api.obtenerGanancias(repartidorId, semana),
      obtenerInvitacion: () => api.obtenerInvitacion(repartidorId),
      obtenerClabe: () => api.obtenerClabe(repartidorId),
      guardarClabe: (datos) => api.guardarClabe(repartidorId, datos),
      obtenerDepositos: () => api.obtenerDepositos(repartidorId),
      enviarDeposito: (deposito) => api.enviarDeposito(repartidorId, deposito),
      crearFicha: () => api.crearFicha(repartidorId),
      obtenerCuenta: () => api.obtenerCuenta(repartidorId),
      obtenerPerfil: () => api.obtenerPerfil(repartidorId),
      guardarPerfil: (datos) => api.guardarPerfil(repartidorId, datos),
      obtenerFoto: ({ tipo }) => api.obtenerFoto(repartidorId, tipo),
      obtenerEliminacion: () => api.obtenerEliminacion(repartidorId),
      pedirEliminacion: (identidad) => api.pedirEliminacion(repartidorId, identidad),
      retirarEliminacion: () => api.retirarEliminacion(repartidorId),
      obtenerRevisiones: () => api.obtenerRevisiones(repartidorId),
      enviarRevision: (revision) => api.enviarRevision(repartidorId, revision),
      obtenerReportes: () => api.obtenerReportes(repartidorId),
      enviarReporte: (reporte) => api.enviarReporte(repartidorId, reporte),
      obtenerChat: (pedidoId) => api.obtenerChat(repartidorId, pedidoId),
      enviarMensaje: (pedidoId, mensaje) => api.enviarMensaje(repartidorId, pedidoId, mensaje),
      marcarLeido: (pedidoId, hasta) => api.marcarLeido(repartidorId, pedidoId, hasta),
      enviarUbicacion: (punto) => api.enviarUbicacion(repartidorId, punto),
      descartarError: (idCambio, motivo) => almacen.descartarError(repartidorId, idCambio, motivo),
      descartarRechazo: (idCambio) => almacen.descartarRechazo(idCambio),
      limpiarAlSalir: () => almacen.limpiarAlSalir(repartidorId),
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
