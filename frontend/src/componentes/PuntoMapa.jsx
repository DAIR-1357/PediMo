import { useState } from 'react'
import Mapa from '../pantallas/Mapa.jsx'

/** Un punto que se puede abrir en el mapa. El mapa usa datos: se carga solo si lo pide. @param de 'negocio' o 'entrega' */
export default function PuntoMapa({ de, ubicacion }) {
  const [abierto, setAbierto] = useState(false)
  if (abierto) return <Mapa de={de} inicial={ubicacion} />
  return <button type="button" className="boton boton-secundario" onClick={() => setAbierto(true)}>Ver en el mapa</button>
}
