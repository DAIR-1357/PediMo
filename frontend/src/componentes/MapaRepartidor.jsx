import { useEffect, useRef, useState } from 'react'
import Aviso from './Aviso.jsx'

/**
 * Mapa con el repartidor en movimiento: lo ven el cliente (con su entrega) y el negocio (destino null).
 * Se carga aparte, como pantallas/Mapa.jsx.
 */
export default function MapaRepartidor({ negocio, destino, repartidor }) {
  const contenedor = useRef(null)
  const mapa = useRef(null)
  const [listo, setListo] = useState(false)
  const [fallo, setFallo] = useState(false)

  useEffect(() => {
    let vigente = true
    import('../mapa.js').then(
      ({ crearMapaSeguimiento }) => {
        if (!vigente) return
        mapa.current = crearMapaSeguimiento(contenedor.current)
        setListo(true)
      },
      () => vigente && setFallo(true),
    )
    return () => {
      vigente = false
      mapa.current?.quitar()
      mapa.current = null
    }
  }, [])

  // Antes del encuadre: así entra el repartidor en cuanto aparece.
  useEffect(() => {
    if (listo) mapa.current.poner('repartidor', repartidor)
  }, [listo, repartidor])

  // Se encuadra al cargar y cuando aparece el repartidor; no en cada consulta, para no mover lo que la persona acomodó.
  const hayRepartidor = repartidor !== null
  const fijos = JSON.stringify([negocio, destino])
  useEffect(() => {
    if (!listo) return
    const [n, d] = JSON.parse(fijos)
    mapa.current.poner('negocio', n)
    mapa.current.poner('destino', d)
    mapa.current.ajustar()
  }, [listo, fijos, hayRepartidor])

  if (fallo) return <Aviso>No se pudo cargar el mapa. Revisa tu señal.</Aviso>
  return <div ref={contenedor} className="mapa" role="group" aria-label="Mapa con el repartidor" />
}
