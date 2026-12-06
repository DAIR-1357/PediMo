import { useCallback, useEffect, useState } from 'react'
import { EVENTO_ENTRAR } from '../sesion.js'

/**
 * Pide datos al abrir la pantalla, al recuperar señal, al volver a la app, al volver a entrar y con recargar().
 * `cargando` es true hasta que termina la última consulta pedida, aunque se sigan mostrando los datos anteriores.
 * `consultar` debe ser estable (useCallback): si cambia, los datos anteriores dejan de mostrarse.
 */
export function useConsulta(consultar) {
  const [resultado, setResultado] = useState({})
  const [vez, setVez] = useState(0)
  const recargar = useCallback(() => setVez((v) => v + 1), [])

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

  const actual = resultado.consultar === consultar ? resultado : {}
  return { datos: actual.datos, error: actual.error, cargando: actual.vez !== vez, recargar }
}
