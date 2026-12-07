import { useCallback } from 'react'
import { obtenerPedidoCliente } from '../cliente.js'
import { formatoPesos } from '../formato.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import EstadoConsulta from './restaurante/EstadoConsulta.jsx'

const ESTADOS = {
  PENDIENTE: 'Buscando repartidor',
  ASIGNADO: 'El repartidor va por tu pedido',
  RECOGIDO: 'En camino',
  ENTREGADO: 'Entregado',
  CANCELADO: 'Cancelado',
  DEVUELTO: 'No se entregó',
}

function Pedido({ pedido: p }) {
  return (
    <>
      {p.claveEntrega && (
        <section className="tarjeta" aria-label="Tu clave de entrega">
          <h2>Tu clave de entrega</h2>
          <p className="clave">{p.claveEntrega}</p>
          <p>Dásela al repartidor solo cuando tengas tu pedido en las manos. No la compartas con nadie más.</p>
        </section>
      )}
      <article className="tarjeta">
        <h2>Pedido {p.id} de {p.negocio}</h2>
        <p><strong>{ESTADOS[p.estado] ?? p.estado}</strong></p>
        {p.repartidor && <p>Repartidor: {p.repartidor}</p>}
        <ul className="lista">
          {p.productos.map((x) => <li key={x.productoId}>{x.cantidad} × {x.nombre}</li>)}
        </ul>
        <dl className="montos">
          <dt>{p.pagadoAnticipado ? 'Productos (ya pagados)' : 'Productos'}</dt>
          <dd>{formatoPesos(p.montoComidaCentavos)}</dd>
          <dt>Envío</dt>
          <dd>{formatoPesos(p.tarifaClienteCentavos)}</dd>
          {p.claveEntrega && (
            <>
              <dt>Pagas al recibir</dt>
              <dd>{formatoPesos(p.totalCobrarCentavos)}</dd>
            </>
          )}
        </dl>
      </article>
    </>
  )
}

/** Se abre con el enlace del mensaje de WhatsApp. Si se va la señal, la clave ya mostrada sigue a la vista. */
export default function PedidoCliente({ token }) {
  const consulta = useConsulta(useCallback(() => obtenerPedidoCliente(token), [token]))
  if (consulta.datos === null) {
    return <p className="aviso aviso-alerta">Este enlace ya no sirve. Si tu pedido sigue en camino, abre el mensaje más reciente de Pedimo.</p>
  }
  return (
    <>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos && <Pedido pedido={consulta.datos} />}
      {consulta.datos && !consulta.error && (
        <button type="button" className="boton boton-secundario" disabled={consulta.cargando} onClick={consulta.recargar}>Actualizar</button>
      )}
      <a className="volver" href="#/privacidad">Aviso de privacidad</a>
    </>
  )
}
