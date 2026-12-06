import { useState } from 'react'
import { useAccion } from '../useAccion.js'
import Boton from './Boton.jsx'

/** Botón que pide confirmar antes de actuar. Para acciones con motivo está FormularioMotivo. */
export default function Confirmacion({ textoAbrir, pregunta, textoConfirmar, alConfirmar }) {
  const [abierto, setAbierto] = useState(false)
  const { ocupado, error, ejecutar } = useAccion()

  if (!abierto) {
    return (
      <Boton clase="boton-secundario" onClick={() => setAbierto(true)}>{textoAbrir}</Boton>
    )
  }
  return (
    <div className="formulario" role="group" aria-label={textoAbrir}>
      <p>{pregunta}</p>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={() => setAbierto(false)}>Volver</button>
        <Boton disabled={ocupado} autoFocus onClick={() => ejecutar(alConfirmar)}>{textoConfirmar}</Boton>
      </div>
    </div>
  )
}
