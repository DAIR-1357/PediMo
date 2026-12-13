import { useState } from 'react'
import Campo from '../../componentes/Campo.jsx'
import { formatoPesos } from '../../formato.js'

/**
 * Un cupón por pedido. Si vale y cuánto descuenta lo dice el servidor al cotizar.
 * @param codigo el aplicado, o null
 */
export default function Cupon({ codigo, alCambiar, descuentoCentavos, error, disabled }) {
  const [escrito, setEscrito] = useState('')

  function aplicar(evento) {
    evento.preventDefault()
    alCambiar(escrito.trim().toUpperCase() || null)
  }

  return (
    <section className="tarjeta" aria-labelledby="titulo-cupon">
      <h2 id="titulo-cupon">¿Tienes un cupón?</h2>
      {codigo !== null && !error ? (
        <div className="fila">
          <p className="crece" role="status">
            <strong>{codigo}</strong>{descuentoCentavos > 0 && `: te descuenta ${formatoPesos(descuentoCentavos)}`}
          </p>
          <button type="button" className="boton boton-secundario" disabled={disabled} onClick={() => alCambiar(null)}>Quitar cupón</button>
        </div>
      ) : (
        <form className="formulario" onSubmit={aplicar} noValidate autoComplete="off">
          <Campo
            id="cupon" etiqueta="Código" aria-invalid={Boolean(error)} maxLength={20} autoCapitalize="characters" spellCheck={false}
            value={escrito} disabled={disabled}
            onChange={(e) => {
              setEscrito(e.target.value)
              if (codigo !== null) alCambiar(null) // se deja de usar el que no valió
            }}
          />
          {error && <p className="texto-error" role="alert">{error}</p>}
          <button type="submit" className="boton boton-secundario" disabled={disabled || escrito.trim() === ''}>Aplicar cupón</button>
        </form>
      )}
    </section>
  )
}
