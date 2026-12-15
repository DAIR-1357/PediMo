import { useEffect, useRef, useState } from 'react'
import Aviso from '../componentes/Aviso.jsx'
import Campo from '../componentes/Campo.jsx'
import { useAccion } from './useAccion.js'

const ESPERA_REENVIO_MS = 60_000

/**
 * Un paso de varios, con su botón principal.
 * @param enviar al tocar el botón principal; si falla, lanza el error que se muestra
 * @param antes recibe { ocupado, ejecutar } y devuelve lo que va entre el título y los campos
 * @param pie recibe lo mismo y devuelve los demás botones
 */
export function Paso({ titulo, texto, enviar, antes, pie, children }) {
  const { ocupado, error, ejecutar } = useAccion()

  function alEnviar(evento) {
    evento.preventDefault()
    ejecutar(enviar)
  }

  return (
    <form className="tarjeta acceso" aria-label={titulo} onSubmit={alEnviar} noValidate>
      <h2>{titulo}</h2>
      {antes?.({ ocupado, ejecutar })}
      {children}
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      {texto && <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Un momento…' : texto}</button>}
      {pie?.({ ocupado, ejecutar })}
    </form>
  )
}

/**
 * Código de 6 dígitos que llegó por correo o por WhatsApp.
 * @param enviadoA "al correo ana@…" o "al WhatsApp 747…". @param ayuda qué revisar si no llega
 * @param recienEnviado se acaba de pedir: para otro hay que esperar un minuto
 */
export function PasoCodigo({ enviadoA, ayuda, textoCambiar, recienEnviado, verificar, reenviar, alCambiar }) {
  const codigo = useRef(null)
  const [esperando, setEsperando] = useState(recienEnviado)

  useEffect(() => {
    if (!esperando) return undefined
    const espera = setTimeout(() => setEsperando(false), ESPERA_REENVIO_MS)
    return () => clearTimeout(espera)
  }, [esperando])

  return (
    <Paso
      titulo="Escribe el código"
      texto="Verificar"
      enviar={() => verificar(codigo.current.value)}
      pie={({ ocupado, ejecutar }) => (
        <>
          <p className="nota">¿No llegó? {ayuda} Puedes pedir otro después de un minuto.</p>
          <button
            type="button" className="boton boton-secundario" disabled={ocupado || esperando}
            onClick={() => ejecutar(async () => {
              await reenviar()
              setEsperando(true)
            })}
          >
            Enviar otro código
          </button>
          <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={alCambiar}>{textoCambiar}</button>
        </>
      )}
    >
      <p>Escribe el código de 6 dígitos que enviamos {enviadoA}. Sirve durante 10 minutos. No lo compartas con nadie.</p>
      <Campo id="codigo" etiqueta="Código" ref={codigo} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus />
    </Paso>
  )
}
