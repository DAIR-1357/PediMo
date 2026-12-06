// PROVISIONAL, SOLO DESARROLLO — REEMPLAZAR ANTES DEL PILOTO por PIN o token por repartidor.
// Ver src/repartidor/identidad.js.

import { useState } from 'react'
import { guardarRepartidorId } from '../repartidor/identidad.js'

export default function Configuracion({ repartidorId, alGuardar }) {
  const [valor, setValor] = useState(repartidorId === null ? '' : String(repartidorId))
  const [error, setError] = useState(null)

  function guardar(evento) {
    evento.preventDefault()
    try {
      alGuardar(guardarRepartidorId(valor))
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <form className="tarjeta" onSubmit={guardar} noValidate>
      <p className="aviso aviso-alerta">Pantalla temporal de desarrollo. Antes del piloto se cambia por un PIN.</p>
      <label htmlFor="repartidor-id">Número de repartidor</label>
      <input
        id="repartidor-id"
        inputMode="numeric"
        autoComplete="off"
        value={valor}
        onChange={(e) => setValor(e.target.value)}
        aria-invalid={error !== null}
        aria-describedby={error ? 'repartidor-id-error' : undefined}
      />
      {error && <p id="repartidor-id-error" className="texto-error" role="alert">{error}</p>}
      {repartidorId !== null && (
        <p className="nota">
          Si cambias de repartidor, los cambios sin enviar del anterior se quedan en este teléfono hasta que vuelvas a poner su número.
        </p>
      )}
      <button type="submit" className="boton">Guardar</button>
    </form>
  )
}
