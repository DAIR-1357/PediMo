import { useRef } from 'react'
import { useAccion } from '../pantallas/useAccion.js'

/**
 * Clave que el cliente dice al recibir. La escriben el repartidor y, si el cliente pasa por su pedido, el negocio.
 * Nunca entra al estado de React ni a un atributo del DOM: el campo no es controlado, no tiene name, y se lee una sola vez.
 * @param alEntregar (clave) => Promise
 */
export default function FormularioClave({ alEntregar }) {
  const campo = useRef(null)
  const { ocupado, error, ejecutar } = useAccion()

  function entregar(evento) {
    evento.preventDefault()
    const entrada = campo.current
    ejecutar(async () => {
      await alEntregar(entrada.value)
      entrada.value = ''
    })
  }

  return (
    <form className="formulario" onSubmit={entregar}>
      <label htmlFor="clave-entrega">Clave de entrega (pídesela al cliente)</label>
      <input
        id="clave-entrega"
        ref={campo}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={error !== null}
      />
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="submit" className="boton" disabled={ocupado}>Marcar entregado</button>
    </form>
  )
}
