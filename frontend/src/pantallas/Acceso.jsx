import { useRef } from 'react'
import { entrar, entrarAdmin } from '../acceso.js'
import { leerUltimoId } from '../sesion.js'
import { useAccion } from './useAccion.js'

/** Formulario de acceso. El PIN o la contraseña no pasan por el estado de React. */
function Formulario({ aviso, enviar, children }) {
  const { ocupado, error, ejecutar } = useAccion()

  function alEnviar(evento) {
    evento.preventDefault()
    ejecutar(enviar)
  }

  return (
    <form className="tarjeta acceso" aria-label="Entrar" onSubmit={alEnviar} noValidate>
      {aviso && <p className="aviso aviso-alerta" role="status">{aviso}</p>}
      {children}
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Revisando…' : 'Entrar'}</button>
      {/* Siempre visible: el servidor responde igual con un PIN incorrecto que con el acceso bloqueado. */}
      <p className="nota">Después de 5 intentos fallidos, espera 15 minutos antes de volver a intentar.</p>
    </form>
  )
}

/**
 * Acceso del repartidor o del restaurante. Con `id` solo pide el PIN, porque ya se sabe de quién es la sesión vencida.
 * alEntrar recibe { id, token }, ya guardados.
 */
export function AccesoConPin({ rol, id, aviso, alEntrar }) {
  const numero = useRef(null)
  const pin = useRef(null)

  return (
    <Formulario
      aviso={aviso}
      enviar={async () => alEntrar(await entrar(rol, id ?? numero.current.value, pin.current.value))}
    >
      {id === undefined && (
        <>
          <label htmlFor={`${rol}-id`}>Número de {rol}</label>
          <input id={`${rol}-id`} ref={numero} inputMode="numeric" autoComplete="off" defaultValue={leerUltimoId(rol) ?? ''} />
        </>
      )}
      <label htmlFor="pin">PIN</label>
      <input id="pin" ref={pin} type="password" inputMode="numeric" autoComplete="off" />
    </Formulario>
  )
}

/** alEntrar recibe el token, ya guardado. */
export function AccesoAdmin({ aviso, alEntrar }) {
  const contrasena = useRef(null)

  return (
    <Formulario aviso={aviso} enviar={async () => alEntrar(await entrarAdmin(contrasena.current.value))}>
      <label htmlFor="contrasena">Contraseña de administrador</label>
      <input id="contrasena" ref={contrasena} type="password" autoComplete="current-password" autoFocus />
    </Formulario>
  )
}
