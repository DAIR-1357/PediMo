import { useRef } from 'react'
import { crearContrasena } from '../acceso.js'
import CamposContrasena from './CamposContrasena.jsx'
import { useAccion } from './useAccion.js'

/** Se abre con el enlace que el administrador envió por WhatsApp. La contraseña no pasa por el estado de React. */
export default function Activar({ token, alTerminar }) {
  const contrasena = useRef(null)
  const repetida = useRef(null)
  const { ocupado, error, ejecutar } = useAccion()

  function enviar(evento) {
    evento.preventDefault()
    ejecutar(async () => {
      await crearContrasena(token, contrasena.current.value, repetida.current.value)
      alTerminar()
    })
  }

  return (
    <form className="tarjeta acceso" aria-label="Crear contraseña" onSubmit={enviar} noValidate>
      <h2>Crea tu contraseña</h2>
      <p>La usarás con tu teléfono para entrar a Pedimo. No se la digas a nadie, tampoco al administrador.</p>
      <CamposContrasena contrasena={contrasena} repetida={repetida} />
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar contraseña'}</button>
    </form>
  )
}
