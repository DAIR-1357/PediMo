import { useRef, useState } from 'react'
import { crearContrasena } from '../acceso.js'
import { useAccion } from './useAccion.js'

/** Se abre con el enlace que el administrador envió por WhatsApp. La contraseña no pasa por el estado de React. */
export default function Activar({ token, alTerminar }) {
  const contrasena = useRef(null)
  const repetida = useRef(null)
  const [visible, setVisible] = useState(false)
  const { ocupado, error, ejecutar } = useAccion()
  const tipo = visible ? 'text' : 'password'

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
      <label htmlFor="contrasena">Contraseña</label>
      <input id="contrasena" ref={contrasena} type={tipo} autoComplete="new-password" autoCapitalize="none" aria-describedby="contrasena-ayuda" />
      <p id="contrasena-ayuda" className="nota">Al menos 8 caracteres</p>
      <label htmlFor="repetida">Repite la contraseña</label>
      <input id="repetida" ref={repetida} type={tipo} autoComplete="new-password" autoCapitalize="none" />
      <button type="button" className="boton boton-secundario" aria-pressed={visible} onClick={() => setVisible(!visible)}>
        {visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      </button>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar contraseña'}</button>
    </form>
  )
}
