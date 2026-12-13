import { useState } from 'react'
import { ANCHOS_TICKET, guardarAncho, leerAncho } from '../../restaurante/descargas.js'
import BotonArchivo from './BotonArchivo.jsx'

/** Ticket para la cocina. La impresora debe estar instalada en el equipo. */
export default function ImprimirTicket({ pedir }) {
  const [ancho, setAncho] = useState(leerAncho)

  function cambiar(evento) {
    const nuevo = Number(evento.target.value)
    setAncho(nuevo)
    guardarAncho(nuevo)
  }

  return (
    <section className="tarjeta" aria-label="Imprimir ticket">
      <div className="campo">
        <label htmlFor="ancho-ticket">Ancho del papel</label>
        <select id="ancho-ticket" value={ancho} onChange={cambiar}>
          {ANCHOS_TICKET.map((mm) => <option key={mm} value={mm}>{mm} mm</option>)}
        </select>
      </div>
      <BotonArchivo pedir={() => pedir(ancho)}>Imprimir ticket</BotonArchivo>
    </section>
  )
}
