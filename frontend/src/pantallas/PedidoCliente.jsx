import { useCallback } from 'react'
import { obtenerPedidoCliente } from '../cliente.js'
import Aviso from '../componentes/Aviso.jsx'
import Icono from '../componentes/Icono.jsx'
import PasosPedido from '../componentes/PasosPedido.jsx'
import TeEsperan from '../componentes/TeEsperan.jsx'
import { etapaCliente } from '../etapas.js'
import { formatoPesos } from '../formato.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import { useTiempoReal } from '../tiempoReal.js'
import EstadoConsulta from './restaurante/EstadoConsulta.jsx'

function Pedido({ pedido: p }) {
  const etapa = etapaCliente(p)
  return (
    <>
      {p.esperaHasta && <TeEsperan hasta={p.esperaHasta} />}
      {p.claveEntrega && (
        <section className="tarjeta" aria-label="Tu clave de entrega">
          <h2>Tu clave de entrega</h2>
          <p className="clave">{p.claveEntrega}</p>
          <p>Dásela al repartidor solo cuando tengas tu pedido en las manos. No la compartas con nadie más.</p>
        </section>
      )}
      <article className="tarjeta">
        <h2>Pedido {p.id} de {p.negocio}</h2>
        <p role="status"><strong>{etapa.texto}</strong></p>
        {etapa.detalle && <p>{etapa.detalle}</p>}
        <PasosPedido paso={etapa.paso} />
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
  const consulta = useConsulta(useCallback(() => obtenerPedidoCliente(token), [token]), { enVivo: true })
  // Al terminar el pedido, el servidor deja de enviar la clave y ya no hay más cambios.
  useTiempoReal(consulta.datos?.claveEntrega ? `/api/cliente/pedidos/${token}/eventos` : null)
  if (consulta.datos === null) {
    return <Aviso>Este enlace ya no sirve. Si tu pedido sigue en camino, abre el mensaje más reciente de Pedimo.</Aviso>
  }
  return (
    <>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos && <Pedido pedido={consulta.datos} />}
      {consulta.datos && !consulta.error && (
        <button type="button" className="boton boton-secundario" disabled={consulta.cargando} onClick={consulta.recargar}>Actualizar</button>
      )}
      <a className="volver" href="#/privacidad"><Icono nombre="volver" />Aviso de privacidad</a>
    </>
  )
}
