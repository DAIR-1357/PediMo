import { useId, useRef, useState } from 'react'
import { useBloqueo } from './bloqueo.js'
import { useAccion } from './useAccion.js'

/** Botón que pide un motivo escrito y una confirmación antes de actuar. */
export default function FormularioMotivo({ textoAbrir, pregunta, nota = null, textoConfirmar, alConfirmar }) {
  const [abierto, setAbierto] = useState(false)
  const { ocupado, error, ejecutar } = useAccion()
  const bloqueado = useBloqueo()
  const campo = useRef(null)
  const id = useId()

  if (!abierto) {
    return (
      <button type="button" className="boton boton-peligro" disabled={bloqueado} onClick={() => setAbierto(true)}>
        {textoAbrir}
      </button>
    )
  }

  function confirmar(evento) {
    evento.preventDefault()
    const motivo = campo.current.value
    ejecutar(() => alConfirmar(motivo))
  }

  return (
    <form className="formulario" onSubmit={confirmar}>
      {nota && <p>{nota}</p>}
      <label htmlFor={id}>{pregunta}</label>
      <textarea id={id} ref={campo} rows={2} maxLength={300} autoFocus aria-invalid={error !== null} />
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={() => setAbierto(false)}>Volver</button>
        <button type="submit" className="boton boton-peligro" disabled={ocupado || bloqueado}>{textoConfirmar}</button>
      </div>
    </form>
  )
}
