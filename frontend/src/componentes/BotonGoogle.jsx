import { useEffect, useRef, useState } from 'react'
import { elegirCuentaGoogle, ponerBotonGoogle } from '../google.js'
import { consultarPlataforma, esApp } from '../plataforma.js'
import { useConsulta } from '../restaurante/useConsulta.js'

function LogoGoogle() {
  return (
    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

/** El botón oficial, que pone Google. */
function BotonWeb({ clienteId, recibir }) {
  const lugar = useRef(null)
  const ultimo = useRef(recibir)
  const [intento, setIntento] = useState(0)
  const [fallo, setFallo] = useState(null)
  useEffect(() => {
    ultimo.current = recibir
  })

  useEffect(() => {
    let vigente = true
    let quitar = () => {}
    ponerBotonGoogle(lugar.current, clienteId, (credencial) => ultimo.current(credencial)).then(
      (f) => {
        quitar = f
        if (!vigente) quitar()
      },
      (e) => vigente && setFallo(e.message),
    )
    return () => {
      vigente = false
      quitar()
    }
  }, [clienteId, intento])

  function reintentar() {
    setFallo(null)
    setIntento(intento + 1)
  }

  return (
    <>
      <div ref={lugar} className="boton-google-web" />
      {fallo && (
        <>
          <p className="nota" role="status">{fallo}</p>
          <button type="button" className="boton boton-secundario" onClick={reintentar}>Reintentar con Google</button>
        </>
      )}
    </>
  )
}

/**
 * Continuar con Google. No muestra nada si el servidor no lo tiene encendido.
 * @param ejecutar el de useAccion: ahí se ven la espera y el error
 * @param usar recibe la credencial que da Google
 * @param separador texto entre este botón y lo que sigue, o null
 */
export default function BotonGoogle({ ejecutar, ocupado, usar, separador = 'o con tu correo' }) {
  const clienteId = useConsulta(consultarPlataforma).datos?.googleClienteId ?? null
  if (clienteId === null) return null

  return (
    <div className="con-google">
      {esApp() ? (
        <button
          type="button" className="boton boton-google" disabled={ocupado}
          onClick={() => ejecutar(async () => {
            const credencial = await elegirCuentaGoogle(clienteId)
            if (credencial !== null) await usar(credencial)
          })}
        >
          <LogoGoogle />Continuar con Google
        </button>
      ) : (
        <BotonWeb clienteId={clienteId} recibir={(credencial) => ejecutar(() => usar(credencial))} />
      )}
      {separador && <p className="separador"><span>{separador}</span></p>}
    </div>
  )
}
