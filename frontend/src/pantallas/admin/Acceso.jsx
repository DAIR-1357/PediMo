import { useRef } from 'react'
import { crearApiAdmin } from '../../admin/api.js'
import { guardarToken, limpiarToken } from '../../admin/sesion.js'
import { useAccion } from '../useAccion.js'

/** Pide el token y lo guarda solo si el servidor lo acepta. El campo no pasa por el estado de React. */
export default function Acceso({ aviso, alEntrar }) {
  const campo = useRef(null)
  const { ocupado, error, ejecutar } = useAccion()

  function entrar(evento) {
    evento.preventDefault()
    ejecutar(async () => {
      const token = limpiarToken(campo.current.value)
      await crearApiAdmin(token).obtenerRestaurantes()
      guardarToken(token)
      alEntrar(token)
    })
  }

  return (
    <form className="tarjeta acceso" onSubmit={entrar} noValidate>
      {aviso && <p className="aviso aviso-alerta" role="status">{aviso}</p>}
      <label htmlFor="admin-token">Token de administrador</label>
      <input
        id="admin-token"
        ref={campo}
        type="password"
        autoComplete="off"
        autoFocus
        aria-invalid={error !== null}
        aria-describedby={error ? 'admin-token-error' : undefined}
      />
      {error && <p id="admin-token-error" className="texto-error" role="alert">{error}</p>}
      <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Revisando…' : 'Entrar'}</button>
      <p className="nota">Se olvida al salir o al cerrar esta pestaña.</p>
    </form>
  )
}
