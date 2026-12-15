import { useRef } from 'react'
import { useAccion } from '../pantallas/useAccion.js'

/**
 * Clave que el cliente dice al recibir. La escriben el repartidor y, si el cliente pasa por su pedido, el negocio.
 * Nunca entra al estado de React ni a un atributo del DOM: el campo no es controlado, no tiene name, y se lee una sola vez.
 * @param alEntregar (clave, edadConfirmada) => Promise
 * @param requiereEdad lleva alcohol: antes debe ver una identificación. No se guarda foto ni número.
 */
export default function FormularioClave({ alEntregar, requiereEdad = false }) {
  const campo = useRef(null)
  const casilla = useRef(null)
  const { ocupado, error, ejecutar } = useAccion()

  function entregar(evento) {
    evento.preventDefault()
    const entrada = campo.current
    ejecutar(async () => {
      const edadConfirmada = requiereEdad && casilla.current.checked
      if (requiereEdad && !edadConfirmada) throw new Error('Revisa su identificación y marca que es mayor de 18 años')
      await alEntregar(entrada.value, edadConfirmada)
      entrada.value = ''
    })
  }

  return (
    <form className="formulario" onSubmit={entregar}>
      {requiereEdad && (
        <label className="casilla">
          <input ref={casilla} type="checkbox" />
          <span>Lleva alcohol: vi su identificación y es mayor de 18 años</span>
        </label>
      )}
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
