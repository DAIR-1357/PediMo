import { useCallback, useEffect, useState } from 'react'
import { crearApiCliente } from './api.js'

/**
 * Negocios que guardó el cliente. El catálogo se ve sin cuenta: ahí no hay corazón.
 * @param sesion { id, token } o null
 * @returns { ids, cambiar(negocioId, guardar) }, o null sin sesión o mientras no se sabe
 */
export function useFavoritos(sesion, alPerderAcceso) {
  const [ids, setIds] = useState(null)
  const [api] = useState(() => (sesion?.token ? crearApiCliente(sesion.id, { alPerderAcceso }) : null))

  useEffect(() => {
    if (api === null) return undefined
    let vigente = true
    // Si falla no se avisa: el catálogo sirve igual sin los favoritos.
    api.obtenerFavoritos().then((lista) => vigente && setIds(lista), () => {})
    return () => {
      vigente = false
    }
  }, [api])

  const cambiar = useCallback(async (id, guardar) => setIds(await api.cambiarFavorito(id, guardar)), [api])
  return ids === null ? null : { ids, cambiar }
}
