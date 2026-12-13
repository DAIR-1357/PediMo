import { useEffect, useRef, useState } from 'react'
import Aviso from '../../componentes/Aviso.jsx'
import Estado from '../../componentes/Estado.jsx'
import { textoMensaje } from '../../restaurante/textos.js'
import { useAccion } from '../useAccion.js'

const REVISAR_CADA_MS = 5_000

function CorregirTelefono({ corregir, alCerrar }) {
  const campo = useRef(null)
  const { ocupado, error, ejecutar } = useAccion()

  async function enviar(evento) {
    evento.preventDefault()
    if (await ejecutar(() => corregir(campo.current.value))) alCerrar()
  }

  return (
    <form className="formulario" onSubmit={enviar} noValidate>
      <label htmlFor="telefono-nuevo">Teléfono correcto, con WhatsApp</label>
      <input id="telefono-nuevo" ref={campo} type="tel" maxLength={30} autoComplete="off" autoFocus aria-invalid={error !== null} />
      <p className="nota">El cliente recibirá una clave nueva. La anterior dejará de servir.</p>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={alCerrar}>Volver</button>
        <button type="submit" className="boton" disabled={ocupado}>Corregir y enviar</button>
      </div>
    </form>
  )
}

/** Cómo va el mensaje con el pedido y la clave. El negocio no ve la clave: solo puede reenviar o corregir el teléfono. */
export default function MensajeCliente({ estado, telefono, reenviar, corregir, recargar }) {
  const [corrigiendo, setCorrigiendo] = useState(false)
  const { ocupado, error, ejecutar } = useAccion()
  const enCamino = estado === 'PENDIENTE' || estado === 'ENVIADO'

  useEffect(() => {
    if (!enCamino) return undefined
    const reloj = setInterval(() => document.visibilityState === 'visible' && recargar(), REVISAR_CADA_MS)
    return () => clearInterval(reloj)
  }, [enCamino, recargar])

  return (
    <section className="tarjeta" aria-label="Mensaje al cliente">
      <div className="fila">
        <h2>Mensaje al cliente</h2>
        <Estado valor={estado}>{textoMensaje(estado)}</Estado>
      </div>
      <p>Dile al cliente que le llegará un WhatsApp de Pedimo al {telefono} con su pedido y su clave de entrega.</p>
      {estado === 'FALLIDO' && (
        <Aviso tipo="error" role="alert">
          El mensaje no llegó. Revisa el teléfono con el cliente. Si no tiene WhatsApp, pide al administrador que lo llame.
        </Aviso>
      )}
      {error && <p className="texto-error" role="alert">{error}</p>}
      {corrigiendo ? (
        <CorregirTelefono corregir={corregir} alCerrar={() => setCorrigiendo(false)} />
      ) : (
        <div className="botones">
          <button type="button" className="boton boton-secundario" onClick={() => setCorrigiendo(true)}>Corregir teléfono</button>
          <button type="button" className="boton boton-secundario" disabled={ocupado || estado === 'PENDIENTE'} onClick={() => ejecutar(reenviar)}>
            Reenviar
          </button>
        </div>
      )}
    </section>
  )
}
