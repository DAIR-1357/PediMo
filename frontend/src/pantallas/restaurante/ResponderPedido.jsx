import { useState } from 'react'
import Aviso from '../../componentes/Aviso.jsx'
import FormularioMotivo from '../FormularioMotivo.jsx'
import { useAccion } from '../useAccion.js'

const MINUTOS = [5, 10, 15, 20, 30, 45, 60] // los que acepta el servidor

/** Aceptar con el tiempo de preparación, o rechazar con motivo, un pedido de la app. */
export default function ResponderPedido({ aceptar, rechazar }) {
  const [minutos, setMinutos] = useState(20)
  const { ocupado, error, ejecutar } = useAccion()
  return (
    <section className="tarjeta" aria-label="Responder el pedido">
      <fieldset className="opciones-chicas">
        <legend>¿En cuánto tiempo estará listo?</legend>
        {MINUTOS.map((m) => (
          <label key={m}>
            <input type="radio" name="minutos" value={m} checked={minutos === m} onChange={() => setMinutos(m)} />
            <span>{m} min</span>
          </label>
        ))}
      </fieldset>
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <button type="button" className="boton" disabled={ocupado} onClick={() => ejecutar(() => aceptar(minutos))}>
        {ocupado ? 'Aceptando…' : `Aceptar, listo en ${minutos} min`}
      </button>
      <FormularioMotivo
        textoAbrir="Rechazar pedido"
        pregunta="¿Por qué no puedes aceptarlo? El cliente verá este motivo."
        textoConfirmar="Confirmar rechazo"
        alConfirmar={rechazar}
      />
    </section>
  )
}
