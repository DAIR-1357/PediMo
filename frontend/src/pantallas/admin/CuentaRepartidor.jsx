import { useCallback } from 'react'
import { formatoFechaHora, formatoPesos } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import ConConsulta from './ConConsulta.jsx'
import FormularioEntrega from './FormularioEntrega.jsx'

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
            <p className="nota">
              Capital usado: provisional hasta la etapa 3d. Todavía incluye pedidos con pago anticipado.
            </p>
            <dl className="montos">
              <dt>Comisión de envío generada</dt>
              <dd>{formatoPesos(c.comisionGeneradaCentavos)}</dd>
              <dt>Comisión entregada</dt>
              <dd>{formatoPesos(c.comisionEntregadaCentavos)}</dd>
            </dl>
            <dl className="montos montos-cierre">
              <dt>{c.pendienteCentavos < 0 ? 'La plataforma le debe' : 'Pendiente de entregar'}</dt>
              <dd>{formatoPesos(Math.abs(c.pendienteCentavos))}</dd>
            </dl>
            <FormularioEntrega api={api} repartidorId={id} pendienteCentavos={c.pendienteCentavos} alRegistrar={consulta.recargar} />
            {c.entregas.length > 0 && (
              <>
                <h3>Últimas entregas</h3>
                <ul className="lista">
                  {c.entregas.map((e) => (
                    <li key={e.id} className="fila">
                      <span>{formatoFechaHora(e.fecha)}</span>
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
