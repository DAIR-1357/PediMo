// Ubicación del repartidor desde que toma un pedido hasta que lo entrega. El servidor la guarda en memoria y sin historial.
// Solo con la app abierta: en segundo plano el sistema detiene el GPS de la página.

export const INTERVALO_ENVIO_MS = 15_000
export const ESPERA_SIN_PEDIDO_MS = 60_000 // el servidor ya no le ve pedidos, o hay un cambio por enviar

const PERMISO_NEGADO = 1 // GeolocationPositionError.PERMISSION_DENIED

/** Lo que da el navegador o la app. Devuelve cómo detenerlo. */
function observarNavegador(alPunto, alError) {
  const geo = globalThis.navigator?.geolocation
  if (!geo) {
    alError({ code: 0 })
    return () => {}
  }
  const id = geo.watchPosition(alPunto, alError, { enableHighAccuracy: true, maximumAge: 10_000, timeout: 30_000 })
  return () => geo.clearWatch(id)
}

/**
 * Manda el último punto en cuanto llega el primero y luego cada INTERVALO_ENVIO_MS, aunque no se mueva:
 * si deja de llegar, el negocio y el cliente dejan de verlo a los 2 minutos.
 * @param enviar ({latitud, longitud, precision}) => Promise<{compartir: boolean}>
 * @param alNegar se llama una vez si no hay permiso o el teléfono no tiene GPS
 * @returns detener()
 */
export function compartirUbicacion({
  enviar,
  alNegar = () => {},
  observar = observarNavegador,
  programar = (fn, ms) => setTimeout(fn, ms),
  cancelar = (id) => clearTimeout(id),
}) {
  let ultimo = null
  let temporizador = null
  let enviando = false
  let detenido = false

  async function mandar() {
    temporizador = null
    if (detenido || ultimo === null || enviando) return
    enviando = true
    let espera = INTERVALO_ENVIO_MS
    try {
      const { compartir } = await enviar(ultimo)
      if (!compartir) espera = ESPERA_SIN_PEDIDO_MS
    } catch {
      // Sin señal: se intenta en la próxima vuelta.
    } finally {
      enviando = false
    }
    if (!detenido) temporizador = programar(mandar, espera)
  }

  const dejarDeObservar = observar(
    ({ coords }) => {
      ultimo = { latitud: coords.latitude, longitud: coords.longitude, precision: Number.isFinite(coords.accuracy) ? coords.accuracy : null }
      if (temporizador === null && !enviando) mandar()
    },
    (error) => {
      if (error?.code === PERMISO_NEGADO || error?.code === 0) {
        alNegar()
        detener()
      }
    },
  )

  function detener() {
    if (detenido) return
    detenido = true
    cancelar(temporizador)
    dejarDeObservar?.()
  }
  return detener
}
