import { useCallback, useState } from 'react'
import { diaLocal } from '../../cierre.js'
import Renglones from '../../componentes/Renglones.jsx'
import { formatoPesos } from '../../formato.js'
import { formatoDia, lunesDe } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import ConConsulta from './ConConsulta.jsx'

export default function Reportes({ api }) {
  const [hasta, setHasta] = useState(() => diaLocal(new Date()))
  const [desde, setDesde] = useState(() => lunesDe(hasta))
  const consulta = useConsulta(useCallback(() => api.obtenerReporte(desde, hasta), [api, desde, hasta]))

  return (
    <>
      <div className="botones">
        <div className="campo">
          <label htmlFor="desde">Desde</label>
          <input id="desde" type="date" value={desde} onChange={(e) => e.target.value && setDesde(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="hasta">Hasta</label>
          <input id="hasta" type="date" value={hasta} onChange={(e) => e.target.value && setHasta(e.target.value)} />
        </div>
      </div>
      <ConConsulta consulta={consulta}>
        {(r) => (
          <section className="tarjeta" aria-label="Reporte">
            <h2>Del {formatoDia(r.desde)} al {formatoDia(r.hasta)}</h2>
            <dl className="montos">
              <dt>Pedidos entregados</dt>
              <dd>{r.pedidosEntregados}</dd>
              {r.canceladosCobrados > 0 && (
                <>
                  <dt>No entregados por causa del cliente (cobrados)</dt>
                  <dd>{r.canceladosCobrados}</dd>
                </>
              )}
              <dt>Ventas</dt>
              <dd>{formatoPesos(r.ventasCentavos)}</dd>
            </dl>
            <dl className="montos">
              <dt>Comisiones de negocios</dt>
              <dd>{formatoPesos(r.comisionesRestauranteCentavos)}</dd>
              <dt>Comisiones de envío</dt>
              <dd>{formatoPesos(r.comisionesEnvioCentavos)}</dd>
              <dt>Cuotas de servicio</dt>
              <dd>{formatoPesos(r.cuotasServicioCentavos)}</dd>
              {r.cuponesCentavos > 0 && (
                <>
                  <dt>Cupones</dt>
                  <dd>{formatoPesos(-r.cuponesCentavos)}</dd>
                </>
              )}
              <dt>Reclamos aprobados ({r.reclamosAprobados})</dt>
              <dd>{formatoPesos(-r.reclamosAprobadosCentavos)}</dd>
              {r.perdidasCancelacionCentavos > 0 && (
                <>
                  <dt>Cancelaciones que absorbió Pedimo</dt>
                  <dd>{formatoPesos(-r.perdidasCancelacionCentavos)}</dd>
                </>
              )}
              {r.bonosCentavos > 0 && (
                <>
                  <dt>Bonos de repartidores</dt>
                  <dd>{formatoPesos(-r.bonosCentavos)}</dd>
                </>
              )}
              <Renglones
                filas={[
                  ['Pedidos sin repartidor cubiertos a negocios', -r.compensacionesCentavos],
                  ['Reembolsos a clientes que paga Pedimo', -r.reembolsosCentavos],
                  ['Comisión por cobros con tarjeta y fichas', -r.comisionesProcesadorCentavos],
                ]}
              />
            </dl>
            <dl className="montos montos-cierre">
              <dt>Utilidad</dt>
              <dd>{formatoPesos(r.utilidadCentavos)}</dd>
            </dl>
            {r.ivaCobradoCentavos + r.retencionIsrCentavos + r.retencionIvaCentavos > 0 && (
              <>
                <h3>Impuestos de los cortes ya hechos</h3>
                <dl className="montos">
                  <Renglones
                    filas={[
                      ['IVA cobrado en las comisiones', r.ivaCobradoCentavos],
                      ['ISR retenido a negocios', r.retencionIsrCentavos],
                      ['IVA retenido a negocios', r.retencionIvaCentavos],
                    ]}
                  />
                </dl>
                <p className="nota">No es dinero de Pedimo: se entrega al SAT. Cuentan los cortes cuya semana empieza en estas fechas.</p>
              </>
            )}
            <p className="nota">Los reclamos cuentan por su día de creación, aunque se descuenten en un corte posterior.</p>
            <p className="nota">Las ventas son solo los productos de los pedidos entregados, sin envío, cuota, propina ni prioridad. La utilidad no incluye gastos.</p>
          </section>
        )}
      </ConConsulta>
    </>
  )
}
