import { useId, useRef, useState } from 'react'
import Aviso from '../componentes/Aviso.jsx'
import BotonGoogle from '../componentes/BotonGoogle.jsx'
import Campo from '../componentes/Campo.jsx'
import ContactoSoporte from '../componentes/ContactoSoporte.jsx'
import Icono from '../componentes/Icono.jsx'
import { formatoFechaHora, formatoPesos } from '../formato.js'
import { INICIO_CLIENTE } from '../rutas.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import EstadoConsulta from './restaurante/EstadoConsulta.jsx'
import { useAccion } from './useAccion.js'

/**
 * Comprueba quién es antes de eliminar o de solicitarlo: con su contraseña o con su cuenta de Google.
 * @param formas { conContrasena, conGoogle }: con qué entra esta cuenta
 * @param confirmar ({ contrasena } | { credencialGoogle }, casilla) => Promise
 */
function ConfirmarIdentidad({ formas: { conContrasena, conGoogle }, textoBoton, casilla = null, confirmar, alCancelar }) {
  const id = useId()
  const acepto = useRef(null)
  const { ocupado, error, ejecutar } = useAccion()

  async function seguir(identidad) {
    if (casilla && !acepto.current.checked) throw new Error('Marca la casilla para continuar')
    await confirmar(identidad, acepto.current?.checked === true)
  }

  function enviar(evento) {
    evento.preventDefault()
    const contrasena = new FormData(evento.currentTarget).get('contrasena')
    ejecutar(async () => {
      if (!contrasena) throw new Error('Escribe tu contraseña')
      await seguir({ contrasena })
    })
  }

  return (
    <form className="formulario" onSubmit={enviar} noValidate>
      {casilla && (
        <div className="opciones-lista">
          <label>
            <input ref={acepto} type="checkbox" name="acepto" />
            <span className="crece">{casilla}</span>
          </label>
        </div>
      )}
      {conGoogle && (
        <>
          <p>Confirma que eres tú con la cuenta de Google con la que entras. Al elegirla, {textoBoton === 'Eliminar para siempre' ? 'se elimina' : 'queda pedido'}.</p>
          <BotonGoogle ejecutar={ejecutar} ocupado={ocupado} usar={(credencialGoogle) => seguir({ credencialGoogle })} separador={conContrasena ? 'o con tu contraseña' : null} />
        </>
      )}
      {conContrasena && <Campo id={`${id}-contrasena`} name="contrasena" type="password" etiqueta="Tu contraseña" autoComplete="current-password" maxLength={200} />}
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={alCancelar}>Volver</button>
        {conContrasena && <button type="submit" className="boton boton-peligro" disabled={ocupado}>{ocupado ? 'Un momento…' : textoBoton}</button>}
      </div>
    </form>
  )
}

function ClienteAbierto({ obtener, eliminar, alTerminar, alCancelar }) {
  const consulta = useConsulta(obtener)
  const { pendientes, saldoCentavos } = consulta.datos ?? {}

  async function confirmar(identidad, aceptaPerderSaldo) {
    await eliminar(identidad, aceptaPerderSaldo)
    alTerminar()
  }

  return (
    <>
      <p>Borramos tu nombre, correo, teléfono, direcciones, mensajes y fotos, también de tus pedidos anteriores. Guardamos montos y fechas, sin tus datos. No se puede deshacer.</p>
      <EstadoConsulta consulta={consulta} />
      {pendientes?.length > 0 && (
        <>
          <Aviso tipo="error">Todavía no puedes eliminarla:</Aviso>
          <ul>{pendientes.map((p) => <li key={p}>{p}</li>)}</ul>
          <button type="button" className="boton boton-secundario" onClick={alCancelar}>Volver</button>
        </>
      )}
      {pendientes?.length === 0 && (
        <ConfirmarIdentidad
          formas={consulta.datos}
          textoBoton="Eliminar para siempre"
          casilla={saldoCentavos > 0 ? `Entiendo que pierdo mi saldo de ${formatoPesos(saldoCentavos)}` : null}
          confirmar={confirmar}
          alCancelar={alCancelar}
        />
      )}
    </>
  )
}

/** Cliente: se elimina al momento. */
export function EliminarCliente(props) {
  const [abierto, setAbierto] = useState(false)
  return (
    <section className="tarjeta" aria-label="Eliminar mi cuenta">
      <h2>Eliminar mi cuenta</h2>
      {abierto ? (
        <ClienteAbierto {...props} alCancelar={() => setAbierto(false)} />
      ) : (
        <button type="button" className="boton boton-peligro" onClick={() => setAbierto(true)}>Eliminar mi cuenta</button>
      )}
    </section>
  )
}

/** Quien todavía no es repartidor ni negocio: al momento, con su solicitud y sus fotos. */
export function EliminarSolicitante({ formas, eliminar, alTerminar }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <section className="tarjeta" aria-label="Eliminar mi cuenta">
      <h2>Eliminar mi cuenta</h2>
      {abierto ? (
        <>
          <p>Borramos tu cuenta, tu solicitud y todas tus fotos. No se puede deshacer.</p>
          <ConfirmarIdentidad
            formas={formas}
            textoBoton="Eliminar para siempre"
            confirmar={async (identidad) => {
              await eliminar(identidad)
              alTerminar()
            }}
            alCancelar={() => setAbierto(false)}
          />
        </>
      ) : (
        <button type="button" className="boton boton-peligro" onClick={() => setAbierto(true)}>Eliminar mi cuenta</button>
      )}
    </section>
  )
}

/** Repartidor y negocio: la piden, y el administrador la cierra al saldar cuentas. @param borra qué se borra, en un enunciado */
export function SolicitarEliminacion({ obtener, pedir, retirar, borra }) {
  const consulta = useConsulta(obtener)
  const [abierto, setAbierto] = useState(false)
  const { ocupado, error, ejecutar } = useAccion()
  const solicitadaEn = consulta.datos?.solicitadaEn

  return (
    <section className="tarjeta" aria-label="Eliminar mi cuenta">
      <h2>Eliminar mi cuenta</h2>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos && (solicitadaEn ? (
        <>
          <p>La pediste el {formatoFechaHora(solicitadaEn)}. La cerramos cuando no haya pedidos en curso ni dinero pendiente. Mientras tanto puedes seguir entrando.</p>
          {error && <p className="texto-error" role="alert">{error}</p>}
          <button
            type="button" className="boton boton-secundario" disabled={ocupado}
            onClick={() => ejecutar(async () => {
              await retirar()
              consulta.recargar()
            })}
          >
            Ya no quiero eliminarla
          </button>
        </>
      ) : abierto ? (
        <>
          <p>{borra} Guardamos pedidos, montos y cortes. Cuando la cerremos no se puede recuperar.</p>
          <ConfirmarIdentidad
            formas={consulta.datos}
            textoBoton="Pedir que la eliminen"
            confirmar={async (identidad) => {
              await pedir(identidad)
              setAbierto(false)
              consulta.recargar()
            }}
            alCancelar={() => setAbierto(false)}
          />
        </>
      ) : (
        <button type="button" className="boton boton-peligro" onClick={() => setAbierto(true)}>Eliminar mi cuenta</button>
      ))}
    </section>
  )
}

/** Página pública que pide Google Play: cómo eliminar la cuenta sin instalar la app. */
export default function PaginaEliminarCuenta() {
  return (
    <>
      <article className="tarjeta">
        <h2>Eliminar tu cuenta de Pedimo</h2>
        <p>Puedes hacerlo aquí mismo, sin instalar la app. Entra y baja hasta “Eliminar mi cuenta”.</p>
        <h3>Si pides con Pedimo</h3>
        <p>Se elimina al momento. Borramos tu nombre, correo, teléfono, direcciones, mensajes y fotos. Si tienes un pedido en curso, un reporte o una devolución, primero hay que terminarlos.</p>
        <a className="boton" href="#/c/perfil">Entrar a mi cuenta de cliente</a>
        <a className="volver" href="#/c/registro">Olvidé mi contraseña</a>
        <h3>Si eres repartidor o tienes un negocio</h3>
        <p>La pides desde tu perfil y la cerramos cuando no haya pedidos ni dinero pendiente. Borramos tus datos personales, documentos y fotos. Si tu solicitud todavía no se aprueba, se elimina al momento.</p>
        <a className="boton boton-secundario" href="#/entrar">Entrar a mi cuenta de trabajo</a>
        <h3>Qué guardamos</h3>
        <p>Montos, fechas, cortes y facturas, porque la ley nos pide conservarlos, sin los datos personales de los clientes. Si tu cuenta estaba bloqueada, también una huella cifrada de tu teléfono o de tu INE, solo para reconocerla si abres otra. Las copias de respaldo pueden tardar más en eliminarse.</p>
        <a className="volver" href="#/privacidad">Aviso de privacidad</a>
      </article>
      <ContactoSoporte />
    </>
  )
}

export function CuentaEliminada() {
  return (
    <section className="tarjeta" role="status">
      <h2>Tu cuenta se eliminó</h2>
      <p>Ya borramos tus datos. Si algún día quieres volver, puedes crear otra.</p>
      <a className="volver" href={INICIO_CLIENTE}><Icono nombre="volver" />Ir al inicio</a>
    </section>
  )
}
