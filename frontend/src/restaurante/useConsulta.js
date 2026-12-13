import { useCallback, useEffect, useState } from 'react'
import { EVENTO_ENTRAR } from '../sesion.js'
import { EVENTO_PEDIDOS, EVENTO_UBICACION } from '../tiempoReal.js'

/**
 * Pide datos al abrir la pantalla, al recuperar señal, al volver a la app, al volver a entrar y con recargar().
 * `cargando` es true hasta que termina la última consulta pedida, aunque se sigan mostrando los datos anteriores.
 * Con enVivo, también cuando el servidor avisa que cambió un pedido, o que se movió su repartidor (solo llega a las
 * pantallas del cliente, para "Ya casi llega"). Esa recarga no activa `cargando`: quien usa
 * la pantalla no la pidió y no debe perder el botón que está por tocar.
 * `consultar` debe ser estable (useCallback): si cambia, los datos anteriores dejan de mostrarse.
 */
export function useConsulta(consultar, { enVivo = false } = {}) {
  const [resultado, setResultado] = useState({})
  // pedida: la última vez que se pidió desde la pantalla. Cualquier respuesta de esa vez o posterior la atiende.
  const [{ vez, pedida }, setVeces] = useState({ vez: 0, pedida: 0 })
  const recargar = useCallback(() => setVeces((v) => ({ vez: v.vez + 1, pedida: v.vez + 1 })), [])

  useEffect(() => {
    let vigente = true
    consultar().then(
      (datos) => vigente && setResultado({ consultar, datos, vez }),
      // Si falla al recargar, se conserva lo último recibido junto con el error.
      (e) => vigente && setResultado((r) => ({ ...(r.consultar === consultar ? r : {}), consultar, error: e.message, vez })),
    )
    return () => {
      vigente = false
    }
  }, [consultar, vez])

  useEffect(() => {
    const alVolver = () => document.visibilityState === 'visible' && recargar()
    window.addEventListener('online', recargar)
    window.addEventListener(EVENTO_ENTRAR, recargar)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      window.removeEventListener('online', recargar)
      window.removeEventListener(EVENTO_ENTRAR, recargar)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [recargar])

  useEffect(() => {
    if (!enVivo) return undefined
    const alCambiar = () => setVeces((v) => ({ ...v, vez: v.vez + 1 }))
    window.addEventListener(EVENTO_PEDIDOS, alCambiar)
    window.addEventListener(EVENTO_UBICACION, alCambiar)
    return () => {
      window.removeEventListener(EVENTO_PEDIDOS, alCambiar)
      window.removeEventListener(EVENTO_UBICACION, alCambiar)
    }
  }, [enVivo])

  const actual = resultado.consultar === consultar ? resultado : {}
  return { datos: actual.datos, error: actual.error, cargando: !(actual.vez >= pedida), recargar }
}
