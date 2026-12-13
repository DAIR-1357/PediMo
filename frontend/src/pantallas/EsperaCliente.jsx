import { textoFalta, useFalta } from '../useFalta.js'
import { CAUSA_AUSENTE } from '../repartidor/reglas.js'
import FormularioMotivo from './FormularioMotivo.jsx'
import { useAccion } from './useAccion.js'

const notaCancelar = ({ metodoPago, pagadoAnticipado }) => {
  if (metodoPago === 'TARJETA') return 'Regresa los productos al negocio si se puede. Pedimo revisará el pedido para pagarte tu envío.'
  return `${pagadoAnticipado ? '' : 'Regresa los productos al negocio para que te devuelva tu dinero. '}El cliente no podrá volver a pedir en la app hasta que Pedimo lo revise.`
}

/** El cliente no sale: se le avisa, corre el tiempo y al terminar se puede cancelar. Solo con el pedido recogido. */
export default function EsperaCliente({ pedido, avisar, cancelar }) {
  const { ocupado, error, ejecutar } = useAccion()
  const falta = useFalta(pedido.esperaHasta ?? null)
  const llamar = <a href={`tel:${pedido.receptor?.telefono ?? pedido.clienteTelefono}`}>Llámale también</a>

  if (falta === null) {
    return (
      <div className="campo">
        <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={() => ejecutar(avisar)}>
          {ocupado ? 'Avisando…' : 'El cliente no sale'}
        </button>
        <p className="nota">Tócalo al llegar a la puerta. Necesita señal.</p>
        {error && <p className="texto-error" role="alert">{error}</p>}
      </div>
    )
  }
  if (falta > 0) {
    return (
      <section className="tarjeta" aria-label="Espera al cliente">
        <h2>Espera al cliente</h2>
        <p className="clave" role="timer">{textoFalta(falta)}</p>
        <p>{pedido.origen === 'APP' ? 'Ya le avisamos que estás afuera.' : 'A este cliente no le llegan avisos.'} Si sale, pídele su clave y entrégalo normal.</p>
        <p>{llamar}</p>
      </section>
    )
  }
  return (
    <FormularioMotivo
      textoAbrir="El cliente no salió: cancelar"
      pregunta="¿Qué hiciste para encontrarlo?"
      nota={`Ya terminó el tiempo de espera. ${notaCancelar(pedido)}`}
      textoConfirmar="Cancelar por cliente ausente"
      alConfirmar={(motivo) => cancelar(motivo, CAUSA_AUSENTE)}
    />
  )
}
