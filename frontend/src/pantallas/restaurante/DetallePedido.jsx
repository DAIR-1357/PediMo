import { useCallback } from 'react'
import { formatoPesos } from '../../formato.js'
import { formatoDia, textoEstadoPedido } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import FormularioMotivo from '../FormularioMotivo.jsx'
import EstadoConsulta from './EstadoConsulta.jsx'
import MensajeCliente from './MensajeCliente.jsx'

const EN_CURSO = ['PENDIENTE', 'ASIGNADO', 'RECOGIDO']
const CANCELABLES = ['PENDIENTE', 'ASIGNADO'] // el servidor lo vuelve a validar

function Pedido({ pedido, alCancelar, mensaje }) {
  const enCurso = EN_CURSO.includes(pedido.estado)
  const entregado = pedido.estado === 'ENTREGADO'
  const cancelable = CANCELABLES.includes(pedido.estado)
  return (
    <>
      {enCurso && pedido.mensaje && <MensajeCliente estado={pedido.mensaje} telefono={pedido.clienteTelefono} {...mensaje} />}
      {/* Solo llega en pedidos sin mensaje. */}
      {enCurso && pedido.claveEntrega && (
        <section className="tarjeta" aria-label="Clave de entrega">
          <h2>Clave de entrega</h2>
          <p className="clave">{pedido.claveEntrega}</p>
          <p className="nota">Díctasela solo al cliente. El repartidor se la pide al entregar.</p>
        </section>
      )}
      <article className="tarjeta">
        <div className="fila">
          <h2>Pedido {pedido.id}</h2>
          <span className="estado">{textoEstadoPedido(pedido.estado)}</span>
        </div>
        {pedido.motivoCancelacion && <p>Motivo: {pedido.motivoCancelacion}</p>}
        <p>{formatoDia(pedido.dia)}</p>
        <ul className="lista">
          {pedido.productos.map((p) => (
            <li key={p.productoId} className="fila">
              <span>{p.cantidad} × {p.nombre}</span>
              <span>{formatoPesos(p.precioUnitarioCentavos)} c/u</span>
            </li>
          ))}
        </ul>
        <div>
          <h3>Cliente</h3>
          <p>{pedido.clienteNombre}</p>
          <p>{pedido.clienteDireccion} ({pedido.distanciaKm} km)</p>
          <p><a href={`tel:${pedido.clienteTelefono}`}>{pedido.clienteTelefono}</a></p>
        </div>
        <dl className="montos">
          <dt>Productos</dt>
          <dd>{formatoPesos(pedido.montoComidaCentavos)}</dd>
          <dt>Envío</dt>
          <dd>{formatoPesos(pedido.tarifaClienteCentavos)}</dd>
          <dt>Total del cliente</dt>
          <dd>{formatoPesos(pedido.totalClienteCentavos)}</dd>
          {/* Un pedido cancelado o devuelto no genera comisión. */}
          {(enCurso || entregado) && (
            <>
              <dt>{entregado ? 'Tu comisión a Pedimo' : 'Tu comisión al entregarse'}</dt>
              <dd>{formatoPesos(pedido.comisionRestauranteCentavos)}</dd>
            </>
          )}
        </dl>
      </article>
      {pedido.pagadoAnticipado && (cancelable || pedido.estado === 'CANCELADO') && (
        <p className="aviso aviso-alerta" role="status">
          {cancelable ? 'Si cancelas, la' : 'La'} transferencia debe devolverse fuera del sistema.
        </p>
      )}
      {cancelable && (
        <FormularioMotivo
          textoAbrir="Cancelar pedido"
          pregunta="¿Por qué se cancela el pedido?"
          textoConfirmar="Confirmar cancelación"
          alConfirmar={alCancelar}
        />
      )}
    </>
  )
}

export default function DetallePedido({ api, pedidoId }) {
  const consulta = useConsulta(useCallback(() => api.obtenerPedido(pedidoId), [api, pedidoId]))

  async function cancelar(motivo) {
    if (motivo.trim() === '') throw new Error('Escribe el motivo')
    await api.cancelarPedido(pedidoId, motivo)
    consulta.recargar()
  }

  const mensaje = {
    recargar: consulta.recargar,
    reenviar: async () => {
      await api.reenviarMensaje(pedidoId)
      consulta.recargar()
    },
    corregir: async (telefono) => {
      await api.corregirTelefono(pedidoId, telefono)
      consulta.recargar()
    },
  }

  return (
    <>
      <a className="volver" href="#/restaurante/pedidos">Volver a los pedidos</a>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos && <Pedido pedido={consulta.datos} alCancelar={cancelar} mensaje={mensaje} />}
    </>
  )
}
