// TEMPORAL, SOLO DESARROLLO — REEMPLAZAR ANTES DEL PILOTO por PIN o token por restaurante.
// Ver src/restaurante/identidad.js.

import { useState } from 'react'
import { guardarRestauranteId } from '../../restaurante/identidad.js'

export default function ConfiguracionRestaurante({ restauranteId, alGuardar }) {
  const [valor, setValor] = useState(restauranteId === null ? '' : String(restauranteId))
  const [error, setError] = useState(null)

  function guardar(evento) {
    evento.preventDefault()
    try {
      alGuardar(guardarRestauranteId(valor))
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <form className="tarjeta" onSubmit={guardar} noValidate>
      <p className="aviso aviso-alerta">Pantalla temporal de desarrollo. Antes del piloto se cambia por un PIN.</p>
      <label htmlFor="restaurante-id">Número de restaurante</label>
      <input
        id="restaurante-id"
        inputMode="numeric"
        autoComplete="off"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        aria-invalid={error !== null}
        aria-describedby={error ? 'restaurante-id-error' : undefined}
      />
      {error && <p id="restaurante-id-error" className="texto-error" role="alert">{error}</p>}
      <button type="submit" className="boton">Guardar</button>
    </form>
  )
}
