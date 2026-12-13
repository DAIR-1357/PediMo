import { useRef } from 'react'
import { entrarComoCliente, entrarConTelefono, renovar } from '../acceso.js'
import Aviso from '../componentes/Aviso.jsx'
import Campo from '../componentes/Campo.jsx'
import { leerUltimoTelefono } from '../sesion.js'
import { useAccion } from './useAccion.js'

const AYUDA_TRABAJO = (
  <>
    <p className="nota">¿Olvidaste tu contraseña? Pide un enlace nuevo al administrador o, si eres empleado, al dueño del negocio. Si todavía tienes PIN, escríbelo como contraseña.</p>
    <p className="nota">Si tu solicitud todavía no se aprueba, <a href="#/registro">verifica otra vez tu teléfono</a> para crear otra.</p>
  </>
)
const AYUDA_CLIENTE = (
  <p className="nota">¿Olvidaste tu contraseña? <a href="#/c/registro">Verifica otra vez tu teléfono</a> para crear otra.</p>
)

/** Formulario de acceso. La contraseña no pasa por el estado de React. */
function Formulario({ aviso, enviar, ayuda = AYUDA_TRABAJO, children }) {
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
        {ayuda}
      </div>
    </form>
  )
}

/** Teléfono y contraseña. entrar recibe los dos textos. */
function AccesoTelefono({ entrar, ...resto }) {
  const telefono = useRef(null)
  const secreto = useRef(null)

  return (
    <Formulario {...resto} enviar={() => entrar(telefono.current.value, secreto.current.value)}>
      <Campo id="telefono" etiqueta="Teléfono" ref={telefono} type="tel" autoComplete="username" defaultValue={leerUltimoTelefono()} />
      <Campo id="secreto" etiqueta="Contraseña" ref={secreto} type="password" autoComplete="current-password" />
    </Formulario>
  )
}

/** Acceso de repartidores, negocios y administrador. Quien quiere unirse crea su cuenta en Registro.jsx. alEntrar recibe el rol, con la sesión ya guardada. */
export function AccesoUnico({ aviso, alEntrar }) {
  return <AccesoTelefono aviso={aviso} entrar={async (...datos) => alEntrar(await entrarConTelefono(...datos))} />
}

/** Acceso a la cuenta de cliente. alEntrar: la sesión ya quedó guardada. */
export function AccesoCliente({ aviso, alEntrar }) {
  return (
    <AccesoTelefono
      aviso={aviso}
      ayuda={AYUDA_CLIENTE}
      entrar={async (...datos) => {
        await entrarComoCliente(...datos)
        alEntrar()
      }}
    />
  )
}

/** Sesión vencida de un repartidor, restaurante o cliente: ya se sabe de quién es y solo pide la contraseña. */
export function RenovarAcceso({ rol, id, empleadoId, aviso, alEntrar }) {
  const secreto = useRef(null)

  return (
    <Formulario aviso={aviso} ayuda={rol === 'cliente' ? AYUDA_CLIENTE : undefined} enviar={async () => alEntrar(await renovar(rol, id, secreto.current.value, { empleadoId }))}>
      <Campo id="secreto" etiqueta="Contraseña" ref={secreto} type="password" autoComplete="current-password" />
    </Formulario>
  )
}
