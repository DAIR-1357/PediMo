import { useRef } from 'react'
import { entrarConTelefono, renovar } from '../acceso.js'
import Aviso from '../componentes/Aviso.jsx'
import Campo from '../componentes/Campo.jsx'
import { leerUltimoTelefono } from '../sesion.js'
import { useAccion } from './useAccion.js'

/** Formulario de acceso. La contraseña no pasa por el estado de React. */
function Formulario({ aviso, enviar, children }) {
  const { ocupado, error, ejecutar } = useAccion()

  function alEnviar(evento) {
    evento.preventDefault()
    ejecutar(enviar)
  }

  return (
    <form className="tarjeta acceso" aria-label="Entrar" onSubmit={alEnviar} noValidate>
      {aviso && <Aviso role="status">{aviso}</Aviso>}
      {children}
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Revisando…' : 'Entrar'}</button>
      {/* Siempre visible: el servidor responde igual con una contraseña incorrecta que con el acceso bloqueado. */}
      <div className="ayuda-acceso">
        <p className="nota">Después de 5 intentos fallidos, espera 15 minutos antes de volver a intentar.</p>
        <p className="nota">¿Olvidaste tu contraseña? Pide al administrador un enlace nuevo. Si todavía tienes PIN, escríbelo como contraseña.</p>
      </div>
    </form>
  )
}

/** Acceso de todos los roles. Nadie se registra solo: se envía una solicitud. alEntrar recibe el rol, con la sesión ya guardada. */
export function AccesoUnico({ aviso, alEntrar }) {
  const telefono = useRef(null)
  const secreto = useRef(null)

  return (
    <Formulario aviso={aviso} enviar={async () => alEntrar(await entrarConTelefono(telefono.current.value, secreto.current.value))}>
      <Campo id="telefono" etiqueta="Teléfono" ref={telefono} type="tel" autoComplete="username" defaultValue={leerUltimoTelefono()} />
      <Campo id="secreto" etiqueta="Contraseña" ref={secreto} type="password" autoComplete="current-password" />
    </Formulario>
  )
}

/** Sesión vencida de un repartidor o restaurante: ya se sabe de quién es y solo pide la contraseña. */
export function RenovarAcceso({ rol, id, aviso, alEntrar }) {
  const secreto = useRef(null)

  return (
    <Formulario aviso={aviso} enviar={async () => alEntrar(await renovar(rol, id, secreto.current.value))}>
      <Campo id="secreto" etiqueta="Contraseña" ref={secreto} type="password" autoComplete="current-password" />
    </Formulario>
  )
}
