import { useEffect, useRef, useState } from 'react'
import Aviso from './Aviso.jsx'

/** Negocios con pedidos en la última hora. @param negocios al menos uno. Leaflet se carga aparte. */
export default function MapaNegocios({ negocios }) {
  const contenedor = useRef(null)
  const [fallo, setFallo] = useState(false)

  useEffect(() => {
    let vigente = true
    let mapa = null
    import('../mapa.js').then(
      ({ crearMapaNegocios }) => {
        if (vigente) mapa = crearMapaNegocios(contenedor.current, negocios)
      },
      () => vigente && setFallo(true),
    )
    return () => {
      vigente = false
      mapa?.quitar()
    }
  }, [negocios])

  if (fallo) return <Aviso>No se pudo cargar el mapa. Revisa tu señal.</Aviso>
  return <div ref={contenedor} className="mapa" role="group" aria-label="Mapa de negocios con pedidos" />
}
