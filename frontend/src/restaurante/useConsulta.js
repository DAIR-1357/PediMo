import { useCallback, useEffect, useState } from 'react'

/**
 * Pide datos al abrir la pantalla, al recuperar señal, al volver a la app y con recargar().
 * `consultar` debe ser estable (useCallback): si cambia, los datos anteriores dejan de mostrarse.
 */
export function useConsulta(consultar) {
  const [resultado, setResultado] = useState({})
  const [vez, setVez] = useState(0)
  const recargar = useCallback(() => setVez((v) => v + 1), [])

  useEffect(() => {
    let vigente = true
    consultar().then(
      (datos) => vigente && setResultado({ consultar, datos }),
      // Si falla al recargar, se conserva lo último recibido junto con el error.
      (e) => vigente && setResultado((r) => ({ ...(r.consultar === consultar ? r : {}), consultar, error: e.message })),
    )
    return () => {
      vigente = false
    }
  }, [consultar, vez])

  useEffect(() => {
    const alVolver = () => document.visibilityState === 'visible' && recargar()
    window.addEventListener('online', recargar)
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      window.removeEventListener('online', recargar)
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [recargar])

  const actual = resultado.consultar === consultar ? resultado : {}
  return { datos: actual.datos, error: actual.error, recargar }
}
