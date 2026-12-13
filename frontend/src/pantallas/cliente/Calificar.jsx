import { useState } from 'react'
import Campo from '../../componentes/Campo.jsx'
import { useAccion } from '../useAccion.js'

const ESTRELLAS = [1, 2, 3, 4, 5]
const MAX_COMENTARIO = 300 // el mismo límite del servidor

function Estrellas({ nombre, pregunta, valor, alCambiar }) {
  return (
    <fieldset className="estrellas">
      <legend>{pregunta}</legend>
      {ESTRELLAS.map((n) => (
        <label key={n} className={n <= valor ? 'estrella-llena' : undefined}>
          <input type="radio" name={nombre} value={n} checked={valor === n} onChange={() => alCambiar(n)} aria-label={n === 1 ? '1 estrella' : `${n} estrellas`} />
          <span aria-hidden="true">{n <= valor ? '★' : '☆'}</span>
        </label>
      ))}
    </fieldset>
  )
}

/** Negocio y repartidor de un pedido entregado. Una sola vez. @param enviar recibe { negocio, entrega, comentario, comentarioVisible } */
export default function Calificar({ pedido: p, enviar }) {
  const [negocio, setNegocio] = useState(0)
  const [entrega, setEntrega] = useState(0)
  const { ocupado, error, ejecutar } = useAccion()

  function alEnviar(evento) {
    evento.preventDefault()
    const comentario = new FormData(evento.currentTarget).get('comentario')
    ejecutar(async () => {
      if (negocio === 0 || (p.repartidor && entrega === 0)) throw new Error('Toca las estrellas para calificar')
      // Le dice al servidor que aquí se avisó que el negocio lo lee. Las versiones anteriores decían que no.
      await enviar({ negocio, ...(p.repartidor ? { entrega } : {}), comentario, comentarioVisible: true })
    })
  }

  return (
    <form className="tarjeta" aria-label="Calificar" onSubmit={alEnviar}>
      <h2>¿Cómo te fue?</h2>
      <Estrellas nombre="negocio" pregunta={p.negocio.nombre} valor={negocio} alCambiar={setNegocio} />
      {p.repartidor && <Estrellas nombre="entrega" pregunta={`La entrega de ${p.repartidor.nombre}`} valor={entrega} alCambiar={setEntrega} />}
      <Campo id="comentario" etiqueta="Comentario (opcional)" ayuda="Lo leen Pedimo y el negocio. Al negocio no le decimos tu nombre ni de qué pedido es. En la app solo se publica su promedio.">
        <textarea id="comentario" name="comentario" rows={2} maxLength={MAX_COMENTARIO} aria-describedby="comentario-ayuda" />
      </Campo>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="submit" className="boton" disabled={ocupado}>Enviar calificación</button>
    </form>
  )
}
