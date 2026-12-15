import { useRef, useState } from 'react'
import { activarCuenta, crearCuenta, entrarConGoogle, pedirCodigo, verificarCodigo } from '../acceso.js'
import Aviso from '../componentes/Aviso.jsx'
import BotonGoogle from '../componentes/BotonGoogle.jsx'
import Campo from '../componentes/Campo.jsx'
import { consultarPlataforma, enlacePrivacidad } from '../plataforma.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import { RUTA_ENTRAR } from '../rutas.js'
import { leerUltimoCorreo } from '../sesion.js'
import CamposContrasena from './CamposContrasena.jsx'
import { Paso, PasoCodigo } from './PasosCodigo.jsx'

const TEXTOS = {
  unirse: {
    titulo: 'Crea tu cuenta',
    inicio: 'Para unirte como repartidor o negocio, primero crea tu cuenta. Después te pediremos tu teléfono y tus datos. También sirve si olvidaste tu contraseña.',
    contrasena: 'La usarás con tu correo para entrar a Pedimo. No se la digas a nadie, tampoco al administrador.',
    recuperada: 'Ya tenías cuenta: crea una contraseña nueva y conservarás tu información.',
    cerrado: 'Por ahora no se pueden crear cuentas desde aquí. Si quieres unirte, comunícate con Pedimo.',
    rutaEntrar: RUTA_ENTRAR,
  },
  cliente: {
    titulo: 'Crea tu cuenta',
    inicio: 'Usa tu correo para pedir. También sirve si olvidaste tu contraseña.',
    contrasena: 'La usarás con tu correo para entrar a Pedimo. No se la digas a nadie.',
    recuperada: 'Ya tenías cuenta: crea una contraseña nueva y conservarás tu información.',
    cerrado: 'Por ahora no se pueden crear cuentas. Intenta más tarde.',
    rutaEntrar: '#/c/entrar',
  },
  activar: {
    titulo: 'Elige cómo vas a entrar',
    inicio: 'Tu cuenta ya está lista. Elige con qué vas a entrar a Pedimo de ahora en adelante.',
    contrasena: 'La usarás con tu correo para entrar a Pedimo. No se la digas a nadie, tampoco al administrador.',
    cerrado: 'Por ahora no se puede terminar aquí. Intenta más tarde con el mismo enlace.',
    rutaEntrar: RUTA_ENTRAR,
  },
}

/** alSeguir recibe el correo y si se acaba de enviar el código. */
function PasoCorreo({ textos, correoAbierto, inicial, conGoogle, alSeguir }) {
  const correo = useRef(null)

  function usarCodigo() {
    const escrito = correo.current.value.trim()
    if (escrito === '') throw new Error('Escribe el correo al que te llegó el código')
    alSeguir(escrito, false)
  }

  return (
    <Paso
      titulo={textos.titulo}
      texto={correoAbierto ? 'Enviar código' : null}
      enviar={async () => alSeguir(await pedirCodigo(correo.current.value), true)}
      antes={(accion) => (
        <>
          <p>{textos.inicio}</p>
          <BotonGoogle {...accion} usar={conGoogle} separador={correoAbierto ? undefined : null} />
        </>
      )}
      pie={({ ocupado, ejecutar }) => (
        <>
          {/* Al abrir el correo, algunos teléfonos vuelven a cargar esta página. */}
          {correoAbierto && (
            <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={() => ejecutar(usarCodigo)}>
              Ya tengo un código
            </button>
          )}
          <a className="volver" href={textos.rutaEntrar}>Ya tengo cuenta</a>
        </>
      )}
    >
      {correoAbierto && (
        <Campo
          id="correo-registro" etiqueta="Correo electrónico" ayuda="Te enviaremos un código para comprobar que es tuyo"
          ref={correo} type="email" autoComplete="email" autoCapitalize="none" defaultValue={inicial}
        />
      )}
      <p className="nota">
        Consulta cómo usamos tus datos en el <a href={enlacePrivacidad()} target="_blank" rel="noreferrer">aviso de privacidad</a>.
      </p>
    </Paso>
  )
}

/** guardar recibe { registro, contrasena, repetida, nombre }; nombre es undefined si no se pidió. */
function PasoContrasena({ textos, pideNombre, verificado: { registro, recuperada }, guardar, alReiniciar }) {
  const nombre = useRef(null)
  const contrasena = useRef(null)
  const repetida = useRef(null)

  return (
    <Paso
      titulo="Crea tu contraseña"
      texto="Guardar y continuar"
      enviar={() => guardar({ registro, contrasena: contrasena.current.value, repetida: repetida.current.value, nombre: nombre.current?.value })}
      pie={({ ocupado }) => (
        <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={alReiniciar}>Empezar de nuevo</button>
      )}
    >
      <Aviso role="status">Correo verificado.{recuperada && ` ${textos.recuperada}`}</Aviso>
      {/* El nombre solo se pide en una cuenta nueva: si ya existía, conserva el suyo. */}
      {pideNombre && !recuperada && (
        <Campo id="nombre-registro" etiqueta="Tu nombre" ayuda="Lo ven el negocio y el repartidor" ref={nombre} autoComplete="name" maxLength={80} />
      )}
      <p>{textos.contrasena}</p>
      <CamposContrasena contrasena={contrasena} repetida={repetida} />
    </Paso>
  )
}

/**
 * Cuenta nueva, o contraseña nueva para una que ya existe: con Google, o correo, código y contraseña.
 * @param tipo 'cliente'; 'unirse', quien quiere ser repartidor o negocio; 'activar', quien abrió el enlace que le enviaron
 * @param enlace el token de ese enlace
 * @param alTerminar la sesión ya quedó guardada. Recibe su rol
 */
export default function Registro({ tipo, enlace, alTerminar }) {
  const textos = TEXTOS[tipo]
  const paraCliente = tipo === 'cliente'
  // Sin señal no se sabe y se muestra el formulario: el servidor responde si está cerrado.
  const { datos: plataforma } = useConsulta(consultarPlataforma)
  const [correo, setCorreo] = useState(() => leerUltimoCorreo())
  const [paso, setPaso] = useState({ nombre: 'correo' })
  const reiniciar = () => setPaso({ nombre: 'correo' })

  async function conGoogle(credencial) {
    alTerminar(tipo === 'activar' ? await activarCuenta(enlace, { credencialGoogle: credencial }) : await entrarConGoogle(credencial, { paraCliente, crear: !paraCliente }))
  }

  async function verificar(codigo) {
    const verificado = await verificarCodigo(correo, codigo, { paraCliente })
    if (tipo === 'activar' && verificado.recuperada) throw new Error('Ese correo ya abre otra cuenta de Pedimo. Cambia de correo.')
    setPaso({ nombre: 'contrasena', verificado })
  }

  async function guardar({ registro, contrasena, repetida, nombre }) {
    alTerminar(
      tipo === 'activar'
        ? await activarCuenta(enlace, { registro, contrasena, repetida })
        : await crearCuenta(registro, contrasena, repetida, { cliente: paraCliente ? { nombre } : null }),
    )
  }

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
        enviadoA={`al correo ${correo}`}
        ayuda="Revisa que el correo esté bien escrito y busca en correo no deseado."
        textoCambiar="Cambiar correo"
        recienEnviado={paso.recienEnviado}
        verificar={verificar}
        reenviar={() => pedirCodigo(correo)}
        alCambiar={reiniciar}
      />
    )
  }
  if (paso.nombre === 'contrasena') {
    return <PasoContrasena textos={textos} pideNombre={paraCliente} verificado={paso.verificado} guardar={guardar} alReiniciar={reiniciar} />
  }
  return (
    <PasoCorreo
      textos={textos}
      correoAbierto={plataforma?.correoAbierto !== false}
      inicial={correo}
      conGoogle={conGoogle}
      alSeguir={(escrito, recienEnviado) => {
        setCorreo(escrito)
        setPaso({ nombre: 'codigo', recienEnviado })
      }}
    />
  )
}
