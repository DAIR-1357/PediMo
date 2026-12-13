import { useState } from 'react'
import Aviso from '../../componentes/Aviso.jsx'
import MensajesChat from '../../componentes/MensajesChat.jsx'
import { useAccion } from '../useAccion.js'

/** El chat de un pedido reportado. Se pide solo al tocarlo: cada consulta queda registrada en el servidor. */
export default function ChatPedido({ pedidoId, obtener }) {
  const [mensajes, setMensajes] = useState(null)
  const { ocupado, error, ejecutar } = useAccion()
  const nombreDe = (m) => (m.autor === 'CLIENTE' ? 'Cliente' : m.repartidor)
  if (mensajes === null) {
    return (
      <>
        {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
        <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={() => ejecutar(async () => setMensajes(await obtener(pedidoId)))}>
          Ver chat del pedido
        </button>
      </>
    )
  }
  if (mensajes.length === 0) return <p className="nota">Los mensajes ya se borraron.</p>
  return (
    <div className="chat-ventana" role="group" tabIndex={0} aria-label="Chat del pedido">
      <p className="nota">A la derecha, el cliente. A la izquierda, {[...new Set(mensajes.map((m) => m.repartidor))].join(', ')}.</p>
      <MensajesChat mensajes={mensajes} propio="CLIENTE" nombreDe={nombreDe} />
    </div>
  )
}
