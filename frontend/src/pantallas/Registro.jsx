import { useEffect, useRef, useState } from 'react'
import { crearCuenta, pedirCodigo, verificarCodigo } from '../acceso.js'
import Aviso from '../componentes/Aviso.jsx'
import Campo from '../componentes/Campo.jsx'
import { consultarPlataforma, enlacePrivacidad } from '../plataforma.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import { RUTA_ENTRAR } from '../rutas.js'
import { leerUltimoTelefono } from '../sesion.js'
import CamposContrasena from './CamposContrasena.jsx'
import { useAccion } from './useAccion.js'

const ESPERA_REENVIO_MS = 60_000

const TEXTOS_UNIRSE = {
  telefono: 'Para unirte como repartidor o negocio, primero comprobamos tu teléfono. Después te pediremos tus datos.',
  contrasena: 'La usarás con tu teléfono para entrar a Pedimo. No se la digas a nadie, tampoco al administrador.',
  cerrado: 'Por ahora no se pueden crear cuentas desde aquí. Si quieres unirte, comunícate con Pedimo.',
  rutaEntrar: RUTA_ENTRAR,
}
const TEXTOS_CLIENTE = {
  telefono: 'Para pedir, primero comprobamos tu teléfono. También sirve si olvidaste tu contraseña.',
  contrasena: 'La usarás con tu teléfono para entrar a Pedimo. No se la digas a nadie.',
  cerrado: 'Por ahora no se pueden crear cuentas. Intenta más tarde.',
  rutaEntrar: '#/c/entrar',
}

/**
 * Un paso del registro.
 * @param enviar al tocar el botón principal; si falla, lanza el error que se muestra
 * @param pie recibe { ocupado, ejecutar } y devuelve los demás botones
 */
function Paso({ titulo, texto, enviar, pie, children }) {
  const { ocupado, error, ejecutar } = useAccion()

  function alEnviar(evento) {
    evento.preventDefault()
    ejecutar(enviar)
  }

  return (
    <form className="tarjeta acceso" aria-label={titulo} onSubmit={alEnviar} noValidate>
      <h2>{titulo}</h2>
      {children}
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Un momento…' : texto}</button>
      {pie({ ocupado, ejecutar })}
    </form>
  )
}

/** alSeguir recibe el teléfono y si se acaba de enviar el código. */
function PasoTelefono({ textos, inicial, alSeguir }) {
  const telefono = useRef(null)

  function usarCodigo() {
    const numero = telefono.current.value.trim()
    if (numero === '') throw new Error('Escribe el teléfono al que te llegó el código')
    alSeguir(numero, false)
  }

  return (
    <Paso
      titulo="Crea tu cuenta"
      texto="Enviar código"
      enviar={async () => alSeguir(await pedirCodigo(telefono.current.value), true)}
      pie={({ ocupado, ejecutar }) => (
        <>
          {/* Al abrir WhatsApp, algunos teléfonos vuelven a cargar esta página. */}
          <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={() => ejecutar(usarCodigo)}>
            Ya tengo un código
          </button>
          <a className="volver" href={textos.rutaEntrar}>Ya tengo cuenta</a>
        </>
      )}
    >
      <p>{textos.telefono}</p>
      <Campo
        id="telefono-registro"
        etiqueta="Teléfono con WhatsApp"
        ayuda="10 dígitos. Te enviaremos un código, y con este número entrarás a Pedimo"
        ref={telefono}
        type="tel"
        autoComplete="tel-national"
        defaultValue={inicial}
      />
      <p className="nota">
        Consulta cómo usamos tus datos en el <a href={enlacePrivacidad()} target="_blank" rel="noreferrer">aviso de privacidad</a>.
      </p>
    </Paso>
  )
}

function PasoCodigo({ paraCliente, telefono, recienEnviado, alSeguir, alCambiar }) {
  const codigo = useRef(null)
  const [esperando, setEsperando] = useState(recienEnviado)

  useEffect(() => {
    if (!esperando) return undefined
    const espera = setTimeout(() => setEsperando(false), ESPERA_REENVIO_MS)
    return () => clearTimeout(espera)
  }, [esperando])

  async function reenviar() {
    await pedirCodigo(telefono)
    setEsperando(true)
  }

  return (
    <Paso
      titulo="Escribe el código"
      texto="Verificar"
      enviar={async () => alSeguir(await verificarCodigo(telefono, codigo.current.value, { paraCliente }))}
      pie={({ ocupado, ejecutar }) => (
        <>
          <p className="nota">¿No llegó? Revisa que el número sea correcto y tenga WhatsApp. Puedes pedir otro después de un minuto.</p>
          <button type="button" className="boton boton-secundario" disabled={ocupado || esperando} onClick={() => ejecutar(reenviar)}>
            Enviar otro código
          </button>
          <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={alCambiar}>Cambiar número</button>
        </>
      )}
    >
      <p>Escribe el código de 6 dígitos que enviamos al WhatsApp {telefono}. Sirve durante 10 minutos. No lo compartas con nadie.</p>
      <Campo id="codigo" etiqueta="Código" ref={codigo} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus />
    </Paso>
  )
}

function PasoContrasena({ paraCliente, textos, verificado: { registro, recuperada }, alTerminar, alReiniciar }) {
  const nombre = useRef(null)
  const contrasena = useRef(null)
  const repetida = useRef(null)

  async function guardar() {
    // El nombre solo se pide en una cuenta nueva: si ya existía, conserva el suyo.
    const cliente = paraCliente ? { nombre: nombre.current?.value } : null
    await crearCuenta(registro, contrasena.current.value, repetida.current.value, { cliente })
    alTerminar()
  }

  return (
    <Paso
      titulo="Crea tu contraseña"
      texto="Guardar y continuar"
      enviar={guardar}
      pie={({ ocupado }) => (
        <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={alReiniciar}>Empezar de nuevo</button>
      )}
    >
      <Aviso role="status">
        Teléfono verificado.{recuperada && ' Ya tenías cuenta: crea una contraseña nueva y conservarás tu información.'}
      </Aviso>
      {paraCliente && !recuperada && (
        <Campo id="nombre-registro" etiqueta="Tu nombre" ayuda="Lo ven el negocio y el repartidor" ref={nombre} autoComplete="name" maxLength={80} />
      )}
      <p>{textos.contrasena}</p>
      <CamposContrasena contrasena={contrasena} repetida={repetida} />
    </Paso>
  )
}

/**
 * Cuenta nueva, o contraseña nueva para una que ya existe: teléfono, código por WhatsApp y contraseña.
 * @param paraCliente cuenta de cliente; sin él, de quien quiere unirse
 * @param alTerminar la sesión ya quedó guardada
 */
export default function Registro({ paraCliente = false, alTerminar }) {
  const textos = paraCliente ? TEXTOS_CLIENTE : TEXTOS_UNIRSE
  // Sin señal no se sabe y se muestra el formulario: el servidor responde si está cerrado.
  const { datos: plataforma } = useConsulta(consultarPlataforma)
  const [telefono, setTelefono] = useState(() => leerUltimoTelefono())
  const [paso, setPaso] = useState({ nombre: 'telefono' })
  const reiniciar = () => setPaso({ nombre: 'telefono' })

  if (plataforma?.registroAbierto === false) {
    return (
      <section className="tarjeta acceso" role="status">
        <h2>Registro cerrado</h2>
        <p>{textos.cerrado}</p>
        <a className="volver" href={textos.rutaEntrar}>Volver</a>
      </section>
    )
  }
  if (paso.nombre === 'codigo') {
    return (
      <PasoCodigo
        paraCliente={paraCliente}
        telefono={telefono}
        recienEnviado={paso.recienEnviado}
        alSeguir={(verificado) => setPaso({ nombre: 'contrasena', verificado })}
        alCambiar={reiniciar}
      />
    )
  }
  if (paso.nombre === 'contrasena') {
    return (
      <PasoContrasena
        paraCliente={paraCliente}
        textos={textos}
        verificado={paso.verificado}
        alTerminar={alTerminar}
        alReiniciar={reiniciar}
      />
    )
  }
  return (
    <PasoTelefono
      textos={textos}
      inicial={telefono}
      alSeguir={(numero, recienEnviado) => {
        setTelefono(numero)
        setPaso({ nombre: 'codigo', recienEnviado })
      }}
    />
  )
}
