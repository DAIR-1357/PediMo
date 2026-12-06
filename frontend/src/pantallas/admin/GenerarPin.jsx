import { useState } from 'react'
import Confirmacion from './Confirmacion.jsx'

/** Genera el PIN de un repartidor o restaurante y lo muestra una sola vez. generar() devuelve el PIN. */
export default function GenerarPin({ numero, generar }) {
  const [pin, setPin] = useState(null)

  async function confirmar() {
    try {
      setPin(await generar())
    } catch (e) {
      if (e.tipo === 'PETICION' || e.tipo === 'ACCESO') throw e
      // Se pudo cambiar sin que llegara la respuesta, y ese PIN ya no se puede ver.
      throw new Error('No se recibió el PIN y el anterior pudo dejar de servir. Genera otro cuando tengas señal.', { cause: e })
    }
  }

  return (
    <section className="tarjeta" aria-label="PIN de acceso">
      <h2>PIN de acceso</h2>
      {pin === null ? (
        <>
          <p className="nota">Entra con su número ({numero}) y su PIN. Si lo olvida, genera otro.</p>
          <Confirmacion
            textoAbrir="Generar PIN"
            pregunta="El PIN anterior deja de servir y se cierran sus sesiones abiertas."
            textoConfirmar="Confirmar PIN nuevo"
            alConfirmar={confirmar}
          />
        </>
      ) : (
        <>
          <p className="clave">{pin}</p>
          <p className="aviso aviso-alerta" role="status">Anótalo y entrégalo en persona. No se volverá a mostrar.</p>
          <button type="button" className="boton" onClick={() => setPin(null)}>Ya lo anoté</button>
        </>
      )}
    </section>
  )
}
