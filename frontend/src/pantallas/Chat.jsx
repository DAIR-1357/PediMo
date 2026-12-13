import { useEffect, useId, useRef, useState } from 'react'
import MensajesChat from '../componentes/MensajesChat.jsx'
import { nuevoIdRegistro } from '../restaurante/registro.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import { EVENTO_CHAT } from '../tiempoReal.js'
import { useAccion } from './useAccion.js'

const MAX_TEXTO = 500 // el servidor lo vuelve a validar

/**
 * Chat del cliente con su repartidor, igual en las dos pantallas. Mostrar solo mientras el repartidor lleva el pedido.
 * @param yo 'CLIENTE' | 'REPARTIDOR'
 * @param otro cómo se le dice a la otra persona: 'tu repartidor'
 * @param abrir texto del botón
 * @param obtener debe ser estable (useConsulta)
 * @param enviar ({ idRegistro, texto }) => Promise
 * @param marcarLeido id del último mensaje visto => Promise
 */
export default function Chat({ yo, otro, abrir, nota, obtener, enviar, marcarLeido }) {
  const id = useId()
  const consulta = useConsulta(obtener)
  const { recargar } = consulta
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('') // se conserva al cerrar el chat y si falla el envío
  const intento = useRef({})
  const ventana = useRef(null)
  const { ocupado, error, ejecutar } = useAccion()
  const mensajes = consulta.datos ?? []
  const sinLeer = mensajes.filter((m) => m.autor !== yo && !m.leido)
  const ultimoSinLeer = sinLeer.at(-1)?.id
  const ultimo = mensajes.at(-1)?.id

  useEffect(() => {
    window.addEventListener(EVENTO_CHAT, recargar)
    return () => window.removeEventListener(EVENTO_CHAT, recargar)
  }, [recargar])

  // Al quedar leídos, el servidor avisa y se vuelven a pedir. Si falla, se intenta con la siguiente consulta.
  useEffect(() => {
    if (abierto && ultimoSinLeer !== undefined) marcarLeido(ultimoSinLeer).catch(() => {})
  }, [abierto, ultimoSinLeer, marcarLeido])

  useEffect(() => {
    if (abierto && ventana.current) ventana.current.scrollTop = ventana.current.scrollHeight
  }, [abierto, ultimo])

  function alEnviar(evento) {
    evento.preventDefault()
    const limpio = texto.trim()
    if (limpio === '') return
    // Con el mismo id, reintentar sin saber si llegó no lo duplica.
    if (intento.current.texto !== limpio) intento.current = { texto: limpio, idRegistro: nuevoIdRegistro() }
    ejecutar(async () => {
      try {
        await enviar({ idRegistro: intento.current.idRegistro, texto: limpio })
      } catch (e) {
        if (e.tipo === 'PETICION') intento.current = {} // rechazado: no se guardó
        throw e
      }
      intento.current = {}
      setTexto('')
      recargar()
    })
  }

  return (
    <section className="tarjeta" aria-label={`Chat con ${otro}`}>
      <button type="button" className="boton boton-secundario" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        {abierto ? 'Cerrar chat' : abrir}
      </button>
      {!abierto && sinLeer.length > 0 && (
        <p role="status"><strong>{sinLeer.length === 1 ? 'Tienes 1 mensaje nuevo' : `Tienes ${sinLeer.length} mensajes nuevos`}</strong></p>
      )}
      {abierto && (
        <>
          <p className="nota">{nota}</p>
          {mensajes.length > 0 && (
            <div className="chat-ventana" ref={ventana} role="log" tabIndex={0} aria-label="Mensajes">
              <MensajesChat mensajes={mensajes} propio={yo} nombreDe={(m) => (m.autor === yo ? 'Tú' : otro)} />
            </div>
          )}
          {consulta.error && <p className="nota" role="status">No pudimos cargar los mensajes nuevos: {consulta.error}</p>}
          <form className="formulario" onSubmit={alEnviar}>
            <label htmlFor={id}>Tu mensaje</label>
            <textarea id={id} rows={2} maxLength={MAX_TEXTO} value={texto} aria-invalid={error !== null} onChange={(e) => setTexto(e.target.value)} />
            {error && <p className="texto-error" role="alert">{error}</p>}
            {error && <p className="nota">Tu mensaje sigue aquí para que lo corrijas o lo intentes otra vez.</p>}
            <button type="submit" className="boton" disabled={ocupado || texto.trim() === ''}>{ocupado ? 'Enviando…' : 'Enviar mensaje'}</button>
          </form>
        </>
      )}
    </section>
  )
}
