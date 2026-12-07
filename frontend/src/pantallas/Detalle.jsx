import { useRef } from 'react'
import { formatoPesos, textoEstado } from '../formato.js'
import { accionesPermitidas, pagoAlRestaurante } from '../repartidor/reglas.js'
import { irA } from '../rutas.js'
import FormularioMotivo from './FormularioMotivo.jsx'
import { useAccion } from './useAccion.js'

/**
 * La clave de entrega nunca entra al estado de React ni a un atributo del DOM: el campo no es
 * controlado, no tiene name, y se lee una sola vez para ponerla en la cola.
 */
function FormularioEntrega({ alEntregar }) {
  const campo = useRef(null)
  const { ocupado, error, ejecutar } = useAccion()

  function entregar(evento) {
    evento.preventDefault()
    const entrada = campo.current
    ejecutar(async () => {
      await alEntregar(entrada.value)
      entrada.value = ''
    })
  }

  return (
    <form className="tarjeta" onSubmit={entregar}>
      <label htmlFor="clave-entrega">Clave de entrega (pídesela al cliente)</label>
      <input
        id="clave-entrega"
        ref={campo}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={error !== null}
      />
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="submit" className="boton" disabled={ocupado}>Marcar entregado</button>
    </form>
  )
}

export default function Detalle({ pedidoId, vista, acciones }) {
  const { ocupado, error, ejecutar } = useAccion()
  const pedido = vista.pedidos.find((p) => p.id === pedidoId)

  if (!pedido) {
    return (
      <p className="vacio">
        El pedido {pedidoId} ya no está en tu lista. <a href="#/pedidos">Volver a mis pedidos</a>
      </p>
    )
  }

  const permitidas = accionesPermitidas(pedido)
  const registrar = (a, datos) => acciones.registrarCambio({ pedidoId, a, ...datos })

  async function terminar(a, datos) {
    await registrar(a, datos)
    irA('#/pedidos')
  }

  return (
    <>
      <a className="volver" href="#/pedidos">Volver a mis pedidos</a>
      <article className="tarjeta">
        <div className="fila">
          <h2>Pedido {pedido.id}</h2>
          <span className="estado">{textoEstado(pedido.estado)}{pedido.porEnviar && ', por enviar'}</span>
        </div>
        {pedido.restaurante && (
          <div>
            <h3>Recoger</h3>
            <p>{pedido.restaurante.nombre}</p>
            <p>{pedido.restaurante.direccion}</p>
            <p>{pedido.restaurante.contacto}</p>
          </div>
        )}
        <div>
          <h3>Entregar</h3>
          <p>{pedido.clienteNombre}</p>
          <p>{pedido.clienteDireccion} ({pedido.distanciaKm} km)</p>
          <p><a href={`tel:${pedido.clienteTelefono}`}>{pedido.clienteTelefono}</a></p>
        </div>
        <dl className="montos">
          <dt>Pagas al negocio</dt>
          <dd>{formatoPesos(pagoAlRestaurante(pedido))}</dd>
          <dt>Cobras al cliente</dt>
          <dd>{formatoPesos(pedido.totalCobrarCentavos)}</dd>
          <dt>Tu ganancia</dt>
          <dd>{formatoPesos(pedido.pagoRepartidorCentavos)}</dd>
        </dl>
        {pedido.pagadoAnticipado && <p className="nota">Productos ya pagados: cobra solo el envío.</p>}
      </article>

      {permitidas.avisarPlataforma && (
        <p className="aviso aviso-error" role="alert">Clave bloqueada por intentos fallidos: avisa a la plataforma.</p>
      )}
      {error && <p className="aviso aviso-error" role="alert">{error}</p>}
      {permitidas.recoger && (
        <button type="button" className="boton" disabled={ocupado} onClick={() => ejecutar(() => registrar('RECOGIDO'))}>
          Marcar recogido
        </button>
      )}
      {permitidas.entregar && <FormularioEntrega alEntregar={(claveEntrega) => terminar('ENTREGADO', { claveEntrega })} />}
      {permitidas.cancelar && (
        <FormularioMotivo
          textoAbrir="Cancelar pedido"
          pregunta="¿Por qué se cancela el pedido?"
          textoConfirmar="Confirmar cancelación"
          alConfirmar={(motivo) => terminar('CANCELADO', { motivo })}
        />
      )}
    </>
  )
}
