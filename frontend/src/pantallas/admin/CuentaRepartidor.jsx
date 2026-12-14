import { useCallback } from 'react'
import { textoMetodo } from '../../repartidor/depositos.js'
import { textoCausa } from '../../admin/cancelaciones.js'
import { formatoFechaHora, formatoPesos } from '../../formato.js'
import { formatoDia } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import ConConsulta from './ConConsulta.jsx'
import CuentaBancariaRepartidor from './CuentaBancariaRepartidor.jsx'
import FormularioEntrega from './FormularioEntrega.jsx'
import FormularioPago from './FormularioPago.jsx'

/** Cuenta acumulada desde el alta. Los montos los calcula el servidor. */
export default function CuentaRepartidor({ api, id }) {
  const consulta = useConsulta(useCallback(() => api.obtenerCuenta(id), [api, id]))

  return (
    <section className="tarjeta" aria-label="Cuenta">
      <h2>Cuenta</h2>
      <ConConsulta consulta={consulta}>
        {(c) => (
          <>
            <dl className="montos">
              <dt>Pedidos entregados</dt>
              <dd>{c.pedidosEntregados}</dd>
              <dt>Pedidos activos</dt>
              <dd>{c.pedidosActivos}</dd>
              <dt>Ganancia del repartidor</dt>
              <dd>{formatoPesos(c.gananciaCentavos)}</dd>
              <dt>Capital usado</dt>
              <dd>{formatoPesos(c.capitalUsadoCentavos)}</dd>
            </dl>
            <dl className="montos">
              <dt>Comisión de envío y cuota de servicio</dt>
              <dd>{formatoPesos(c.comisionGeneradaCentavos)}</dd>
              <dt>Entregado a Pedimo</dt>
              <dd>{formatoPesos(c.comisionEntregadaCentavos)}</dd>
              {c.descuentosCentavos > 0 && (
                <>
                  <dt>Descuentos por pedidos no entregados y reembolsos</dt>
                  <dd>{formatoPesos(c.descuentosCentavos)}</dd>
                </>
              )}
              {c.bonosCentavos > 0 && (
                <>
                  <dt>Bonos a su favor</dt>
                  <dd>{formatoPesos(c.bonosCentavos)}</dd>
                </>
              )}
              {c.pagosRecibidosCentavos > 0 && (
                <>
                  <dt>Pagado por Pedimo</dt>
                  <dd>{formatoPesos(c.pagosRecibidosCentavos)}</dd>
                </>
              )}
            </dl>
            <dl className="montos montos-cierre">
              <dt>{c.pendienteCentavos < 0 ? 'La plataforma le debe' : 'Pendiente de entregar'}</dt>
              <dd>{formatoPesos(Math.abs(c.pendienteCentavos))}</dd>
            </dl>
            {c.porPagarCentavos > 0 && (
              <p>Por pagar del último corte: <strong>{formatoPesos(c.porPagarCentavos)}</strong>. Plazo: {formatoDia(c.corte.plazoPago)}.</p>
            )}
            {c.pendienteCentavos < 0 && <CuentaBancariaRepartidor cuenta={c.repartidor.cuentaBancaria} />}
            <FormularioPago
              api={api}
              repartidorId={id}
              debeCentavos={Math.max(-c.pendienteCentavos, 0)}
              porPagarCentavos={c.porPagarCentavos}
              alRegistrar={consulta.recargar}
            />
            <FormularioEntrega api={api} repartidorId={id} pendienteCentavos={c.pendienteCentavos} alRegistrar={consulta.recargar} />
            {c.cancelaciones.length > 0 && (
              <>
                <h3>Con tarjeta que no se entregaron</h3>
                <ul className="lista">
                  {c.cancelaciones.map((x) => (
                    <li key={x.pedidoId} className="fila">
                      <span>Pedido {x.pedidoId}, {formatoDia(x.dia)}</span>
                      <span>{x.causa === null ? 'Por resolver' : textoCausa(x.causa)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {c.reembolsos.length > 0 && (
              <>
                <h3>Reembolsos a clientes a su cargo</h3>
                <ul className="lista">
                  {c.reembolsos.map((r, i) => (
                    <li key={i} className="fila">
                      <span>Pedido {r.pedidoId}, {formatoDia(r.dia)}</span>
                      <strong>{formatoPesos(r.montoCentavos)}</strong>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {c.pagos.length > 0 && (
              <>
                <h3>Últimos pagos de Pedimo</h3>
                <ul className="lista">
                  {c.pagos.map((p) => (
                    <li key={p.id} className="fila">
                      <span>{formatoFechaHora(p.fecha)}<span className="nota nota-producto">{p.comprobante}</span></span>
                      <strong>{formatoPesos(p.montoCentavos)}</strong>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {c.entregas.length > 0 && (
              <>
                <h3>Últimas entregas</h3>
                <ul className="lista">
                  {c.entregas.map((e) => (
                    <li key={e.id} className="fila">
                      <span>{formatoFechaHora(e.fecha)}<span className="nota nota-producto">{textoMetodo(e.metodo)}</span></span>
                      <strong>{formatoPesos(e.montoEntregadoCentavos)}</strong>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </ConConsulta>
    </section>
  )
}
