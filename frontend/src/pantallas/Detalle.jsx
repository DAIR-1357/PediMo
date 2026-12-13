import { useRef, useState } from 'react'
import Aviso from '../componentes/Aviso.jsx'
import BarraAccion from '../componentes/BarraAccion.jsx'
import Estado from '../componentes/Estado.jsx'
import Icono from '../componentes/Icono.jsx'
import Vacio from '../componentes/Vacio.jsx'
import { formatoPesos, textoEstado } from '../formato.js'
import { accionesPermitidas, CAUSA_IMPAGO, gananciaPedido, notaCancelar, notaPago, pagoAlRestaurante, puedeMarcarImpago } from '../repartidor/reglas.js'
import { irA } from '../rutas.js'
import FormularioMotivo from './FormularioMotivo.jsx'
import Mapa from './Mapa.jsx'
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
    <form className="formulario" onSubmit={entregar}>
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

/** Punto que marcó el cliente de la app. El mapa usa datos: se carga solo si lo pide. */
function PuntoEntrega({ destino }) {
  const [abierto, setAbierto] = useState(false)
  if (abierto) return <Mapa de="entrega" inicial={destino} />
  return <button type="button" className="boton boton-secundario" onClick={() => setAbierto(true)}>Ver en el mapa</button>
}

export default function Detalle({ pedidoId, vista, acciones }) {
  const { ocupado, error, ejecutar } = useAccion()
  const pedido = vista.pedidos.find((p) => p.id === pedidoId)

  if (!pedido) {
    return (
      <Vacio icono="pedidos">
        El pedido {pedidoId} ya no está en tu lista. <a href="#/pedidos">Volver a mis pedidos</a>
      </Vacio>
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
      <a className="volver" href="#/pedidos"><Icono nombre="volver" />Volver a mis pedidos</a>
      <article className="tarjeta">
        <div className="fila">
          <h2>Pedido {pedido.id}</h2>
          <Estado valor={pedido.estado}>{textoEstado(pedido.estado)}{pedido.porEnviar && ', por enviar'}</Estado>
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
          {pedido.notas && <p className="texto-libre"><strong>Notas:</strong> {pedido.notas}</p>}
          {pedido.destino && <PuntoEntrega destino={pedido.destino} />}
        </div>
        <dl className="montos">
          <dt>Pagas al negocio</dt>
          <dd>{formatoPesos(pagoAlRestaurante(pedido))}</dd>
          <dt className="monto-principal">Cobras al cliente</dt>
          <dd className="monto-principal">{formatoPesos(pedido.totalCobrarCentavos)}</dd>
          <dt>Tu ganancia</dt>
          <dd>{formatoPesos(gananciaPedido(pedido))}</dd>
        </dl>
        {pedido.propinaCentavos > 0 && <p className="nota">Tu ganancia incluye {formatoPesos(pedido.propinaCentavos)} de propina.</p>}
        {notaPago(pedido) && <p className="nota">{notaPago(pedido)}</p>}
      </article>

      {permitidas.avisarPlataforma && (
        <Aviso tipo="error" role="alert">
          Clave bloqueada por intentos fallidos: <a href={`#/soporte/${pedido.id}`}>avisa a soporte</a>.
        </Aviso>
      )}
      <a className="volver" href={`#/soporte/${pedido.id}`}><Icono nombre="soporte" />Reportar un problema</a>
      {puedeMarcarImpago(pedido) && (
        <FormularioMotivo
          textoAbrir="El cliente no pagó"
          pregunta="¿Qué pasó?"
          nota={pedido.pagadoAnticipado
            ? 'No entregues el pedido. Se cancela y el cliente no podrá volver a pedir en la app hasta que Pedimo lo revise.'
            : 'No entregues el pedido. Regresa los productos al negocio para que te devuelva tu dinero. El cliente no podrá volver a pedir en la app hasta que Pedimo lo revise.'}
          textoConfirmar="Confirmar que no pagó"
          alConfirmar={(motivo) => terminar('CANCELADO', { motivo, causa: CAUSA_IMPAGO })}
        />
      )}
      {permitidas.cancelar && (
        <FormularioMotivo
          textoAbrir="Cancelar pedido"
          pregunta="¿Por qué se cancela el pedido?"
          nota={notaCancelar(pedido)}
          textoConfirmar="Confirmar cancelación"
          alConfirmar={(motivo) => terminar('CANCELADO', { motivo })}
        />
      )}
      {permitidas.recoger && (
        <BarraAccion>
          {error && <p className="texto-error" role="alert">{error}</p>}
          <button type="button" className="boton" disabled={ocupado} onClick={() => ejecutar(() => registrar('RECOGIDO'))}>
            Marcar recogido
          </button>
        </BarraAccion>
      )}
      {permitidas.entregar && (
        <BarraAccion>
          <FormularioEntrega alEntregar={(claveEntrega) => terminar('ENTREGADO', { claveEntrega })} />
        </BarraAccion>
      )}
    </>
  )
}
