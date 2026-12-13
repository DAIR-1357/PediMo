// Envía la cola y después descarga los pedidos. Primero la cola, para que la lista
// descargada ya incluya los cambios del repartidor.

import { ErrorApi } from './api.js'
import { aCambioApi, emparejarResultados, esperaReintentoMs } from './reglas.js'

// El servidor acepta 100 cambios y 100 kB por petición; con mala señal conviene un lote chico.
const TAMANO_LOTE = 20
const INTERVALO_MS = 60_000

/**
 * @param almacen ver crearAlmacen
 * @param api ver crearApi
 * @param leerRepartidorId () => number | null
 * @param alCambiar se llama con { sincronizando, sinConexion, error } cuando cambia el estado o los datos
 */
export function crearSincronizador({
  almacen,
  api,
  leerRepartidorId,
  alCambiar = () => {},
  programar = (fn, ms) => setTimeout(fn, ms),
  cancelar = (id) => clearTimeout(id),
}) {
  let estado = { sincronizando: false, sinConexion: false, error: null }
  let enCurso = null
  let repetir = false
  let fallos = 0
  let activo = false
  let temporizador = null

  function actualizar(cambios) {
    estado = { ...estado, ...cambios }
    alCambiar(estado)
  }

  async function enviarCola(repartidorId) {
    for (;;) {
      const lote = await almacen.leerPendientes(repartidorId, TAMANO_LOTE)
      if (lote.length === 0) return
      const pares = emparejarResultados(lote, await api.enviarCambios(repartidorId, lote.map(aCambioApi)))
      await almacen.guardarResultados(pares)
      if (pares.length < lote.length) throw new ErrorApi('SERVIDOR', 'El servidor no respondió por todos los cambios')
    }
  }

  async function pasada() {
    // Se lee una sola vez: si cambia a media pasada, lo ya leído se envía con su dueño.
    const repartidorId = leerRepartidorId()
    if (repartidorId === null) {
      actualizar({ error: 'Configura el id del repartidor' })
      return
    }
    try {
      await enviarCola(repartidorId)
      const { pedidos, sincronizadoEn } = await api.obtenerPedidos(repartidorId)
      await almacen.reemplazarPedidos(repartidorId, pedidos, sincronizadoEn)
      fallos = 0
      // La señal pudo irse mientras terminaba: el aviso debe seguir.
      actualizar({ sinConexion: globalThis.navigator?.onLine === false, error: null })
    } catch (error) {
      const tipo = error instanceof ErrorApi ? error.tipo : 'LOCAL'
      fallos = tipo === 'PETICION' || tipo === 'ACCESO' ? 0 : fallos + 1
      actualizar({ sinConexion: tipo === 'RED', error: error.message })
    }
  }

  async function ejecutar() {
    actualizar({ sincronizando: true })
    try {
      do {
        repetir = false
        await pasada()
      } while (repetir && fallos === 0)
    } finally {
      enCurso = null
      actualizar({ sincronizando: false })
      programarSiguiente()
    }
  }

  function programarSiguiente() {
    cancelar(temporizador)
    temporizador = activo ? programar(sincronizar, fallos > 0 ? esperaReintentoMs(fallos) : INTERVALO_MS) : null
  }

  /** Una sola sincronización a la vez. Si se pide otra durante el envío, se hace al terminar. */
  function sincronizar() {
    if (enCurso) repetir = true
    else enCurso = ejecutar()
    return enCurso
  }

  function alVolver() {
    if (document.visibilityState === 'visible') sincronizar()
  }

  function alPerderSenal() {
    actualizar({ sinConexion: true })
  }

  return {
    sincronizar,
    leerEstado: () => estado,

    /** Guarda el cambio en el teléfono e intenta enviarlo sin esperar la respuesta. */
    async registrarCambio(datos) {
      const repartidorId = leerRepartidorId()
      if (repartidorId === null) throw new TypeError('Configura el id del repartidor')
      const idCambio = await almacen.encolar(repartidorId, datos)
      alCambiar(estado)
      sincronizar()
      return idCambio
    },

    /** Tomar necesita señal: no pasa por la cola. Si el servidor no acepta (409), no cambia nada en el teléfono. */
    async tomarPedido(pedidoId) {
      try {
        await almacen.guardarPedido(await api.tomarPedido(leerRepartidorId(), pedidoId))
      } catch (error) {
        // Si se perdió la respuesta, el pedido pudo quedar tomado: la sincronización lo aclara.
        if (error.tipo !== 'PETICION') sincronizar()
        throw error
      }
      sincronizar()
    },

    /** "Voy por él": con 3 minutos de plazo, no se guarda para después. Si ya no es suyo, la sincronización lo quita. */
    async confirmarPedido(pedidoId) {
      try {
        await api.confirmarPedido(leerRepartidorId(), pedidoId)
      } finally {
        await sincronizar()
      }
    },

    /** Avisar que el cliente no sale también necesita señal: el plazo empieza cuando se le avisa. */
    async avisarEspera(pedidoId) {
      await api.avisarEspera(leerRepartidorId(), pedidoId)
      await sincronizar()
    },

    /** Sincroniza al abrir, al recuperar señal, al volver a la app y cada minuto. Devuelve cómo detenerlo. */
    iniciar() {
      activo = true
      window.addEventListener('online', sincronizar)
      window.addEventListener('offline', alPerderSenal)
      document.addEventListener('visibilitychange', alVolver)
      sincronizar()
      return () => {
        activo = false
        cancelar(temporizador)
        window.removeEventListener('online', sincronizar)
        window.removeEventListener('offline', alPerderSenal)
        document.removeEventListener('visibilitychange', alVolver)
      }
    },
  }
}
