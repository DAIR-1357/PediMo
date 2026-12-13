import { useEffect, useRef, useState } from 'react'
import Icono from './Icono.jsx'

const MAX_INTENTOS = 12
const ENTRE_INTENTOS_MS = 5_000
const ESPERA_GPS_MS = 4_000

/** Punto actual o null. El aviso no debe esperar al GPS: el servidor tiene la última ubicación que compartió. */
function leerPunto() {
  return new Promise((resolver) => {
    if (!navigator.geolocation) return resolver(null)
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolver({ latitud: coords.latitude, longitud: coords.longitude }),
      () => resolver(null),
      { enableHighAccuracy: true, timeout: ESPERA_GPS_MS, maximumAge: 60_000 },
    )
  })
}

const ESTADOS = {
  enviando: 'Avisando a Pedimo…',
  avisado: 'Pedimo ya recibió tu aviso con tu pedido.',
  fallo: 'No se pudo avisar a Pedimo porque no hay señal. Llama al 911.',
}

/**
 * Llama al 911 y avisa a Pedimo. El 911 no necesita datos: el enlace funciona aunque el aviso falle.
 * @param avisar (punto|null) => Promise
 */
export default function BotonEmergencia({ avisar }) {
  const [abierto, setAbierto] = useState(false)
  const [estado, setEstado] = useState(null)
  const vigente = useRef(true)

  useEffect(() => {
    vigente.current = true
    return () => {
      vigente.current = false
    }
  }, [])

  async function mandar() {
    if (estado === 'enviando') return
    setEstado('enviando')
    const punto = await leerPunto()
    for (let intento = 0; intento < MAX_INTENTOS && vigente.current; intento++) {
      try {
        await avisar(punto)
        if (vigente.current) setEstado('avisado')
        return
      } catch {
        await new Promise((listo) => setTimeout(listo, ENTRE_INTENTOS_MS))
      }
    }
    if (vigente.current) setEstado('fallo')
  }

  if (!abierto) {
    return (
      <button type="button" className="boton boton-peligro" onClick={() => setAbierto(true)}>
        <Icono nombre="error" />Emergencia
      </button>
    )
  }
  return (
    <section className="tarjeta emergencia" role="group" aria-label="Emergencia">
      <h2>¿Tienes una emergencia?</h2>
      <p>Al llamar también avisamos a Pedimo, con tu pedido y tu ubicación.</p>
      <a className="boton boton-peligro" href="tel:911" onClick={mandar}>Llamar al 911 y avisar a Pedimo</a>
      <button type="button" className="boton boton-secundario" disabled={estado === 'enviando'} onClick={mandar}>Solo avisar a Pedimo</button>
      {estado && <p role="status"><strong>{ESTADOS[estado]}</strong></p>}
      <button type="button" className="boton boton-secundario" onClick={() => setAbierto(false)}>Cerrar</button>
    </section>
  )
}
