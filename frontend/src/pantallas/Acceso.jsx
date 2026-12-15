import { useRef } from 'react'
import { entrarComoCliente, entrarConCorreo, entrarConGoogle, renovar } from '../acceso.js'
import Aviso from '../componentes/Aviso.jsx'
import BotonGoogle from '../componentes/BotonGoogle.jsx'
import Campo from '../componentes/Campo.jsx'
import { enlacePrivacidad } from '../plataforma.js'
import { leerUltimoCorreo } from '../sesion.js'
import { useAccion } from './useAccion.js'

const AYUDA_TRABAJO = (
  <p className="nota">¿Olvidaste tu contraseña? <a href="#/registro">Crea otra con un código a tu correo</a>.</p>
)
const AYUDA_CLIENTE = (
  <>
    <p className="nota">¿Olvidaste tu contraseña? <a href="#/c/registro">Crea otra con un código a tu correo</a>.</p>
    <p className="nota">
      Si entras con Google por primera vez, se crea tu cuenta. Consulta el <a href={enlacePrivacidad()} target="_blank" rel="noreferrer">aviso de privacidad</a>.
    </p>
  </>
)

/** Formulario de acceso. La contraseña no pasa por el estado de React. @param conGoogle recibe la credencial que da Google */
function Formulario({ aviso, enviar, conGoogle, ayuda = AYUDA_TRABAJO, separador, children }) {
  const { ocupado, error, ejecutar } = useAccion()

  function alEnviar(evento) {
    evento.preventDefault()
    ejecutar(enviar)
  }

  return (
    <form className="tarjeta acceso" aria-label="Entrar" onSubmit={alEnviar} noValidate>
      {aviso && <Aviso role="status">{aviso}</Aviso>}
      <BotonGoogle ejecutar={ejecutar} ocupado={ocupado} usar={conGoogle} separador={separador} />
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

/** Google, o correo y contraseña. entrar recibe los dos textos. */
function AccesoCorreo({ entrar, ...resto }) {
  const correo = useRef(null)
  const secreto = useRef(null)

  return (
    <Formulario {...resto} enviar={() => entrar(correo.current.value, secreto.current.value)}>
      <Campo id="correo" etiqueta="Correo electrónico" ref={correo} type="email" autoComplete="username" autoCapitalize="none" defaultValue={leerUltimoCorreo()} />
      <Campo id="secreto" etiqueta="Contraseña" ref={secreto} type="password" autoComplete="current-password" />
    </Formulario>
  )
}

/** Acceso de repartidores, negocios y administrador. Quien quiere unirse crea su cuenta en Registro.jsx. alEntrar recibe el rol, con la sesión ya guardada. */
export function AccesoUnico({ aviso, alEntrar }) {
  return (
    <AccesoCorreo
      aviso={aviso}
      entrar={async (...datos) => alEntrar(await entrarConCorreo(...datos))}
      conGoogle={async (credencial) => alEntrar(await entrarConGoogle(credencial))}
    />
  )
}

/** Acceso a la cuenta de cliente. alEntrar: la sesión ya quedó guardada. */
export function AccesoCliente({ aviso, alEntrar }) {
  return (
    <AccesoCorreo
      aviso={aviso}
      ayuda={AYUDA_CLIENTE}
      entrar={async (...datos) => {
        await entrarComoCliente(...datos)
        alEntrar()
      }}
      conGoogle={async (credencial) => {
        await entrarConGoogle(credencial, { paraCliente: true })
        alEntrar()
      }}
    />
  )
}

/** Sesión vencida de un repartidor, restaurante o cliente: ya se sabe de quién es y solo falta su contraseña o su Google. */
export function RenovarAcceso({ rol, id, empleadoId, aviso, alEntrar }) {
  const secreto = useRef(null)

  return (
    <Formulario
      aviso={aviso}
      ayuda={rol === 'cliente' ? AYUDA_CLIENTE : undefined}
      separador="o con tu contraseña"
      enviar={async () => alEntrar(await renovar(rol, id, { secreto: secreto.current.value }, { empleadoId }))}
      conGoogle={async (credencial) => alEntrar(await renovar(rol, id, { credencial }, { empleadoId }))}
    >
      <Campo id="secreto" etiqueta="Contraseña" ref={secreto} type="password" autoComplete="current-password" />
    </Formulario>
  )
}
