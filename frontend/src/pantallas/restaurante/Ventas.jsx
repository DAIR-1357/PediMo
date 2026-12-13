import { useCallback, useState } from 'react'
import { diaLocal } from '../../cierre.js'
import Aviso from '../../componentes/Aviso.jsx'
import Estado from '../../componentes/Estado.jsx'
import { formatoFechaHora, formatoPesos } from '../../formato.js'
import { contarPedidos, formatoDia, lunesDe } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import EstadoConsulta from './EstadoConsulta.jsx'

/** Los tres grupos de pedidos, con los montos que calculó el servidor. */
function Grupos({ resumen: { entregados, enCurso, cancelados } }) {
  return (
    <>
      <dt>Ventas entregadas ({contarPedidos(entregados.pedidos)})</dt>
      <dd>{formatoPesos(entregados.montoComidaCentavos)}</dd>
      <dt>En curso ({contarPedidos(enCurso.pedidos)})</dt>
      <dd>{formatoPesos(enCurso.montoComidaCentavos)}</dd>
      <dt>Cancelados ({contarPedidos(cancelados.pedidos)})</dt>
      <dd>{formatoPesos(cancelados.montoComidaCentavos)}</dd>
    </>
  )
}

/** Con tarjeta y cancelados después de que el repartidor los recogió: Pedimo los paga igual. */
function NotaCancelados({ n }) {
  return n > 0 && <p className="nota">Las ventas incluyen {contarPedidos(n)} con tarjeta que se canceló después de recogerse: Pedimo te lo paga igual.</p>
}

function VentasDelDia({ ventas }) {
  return (
    <section className="tarjeta" aria-label="Ventas del día">
      <h2>Ventas del día</h2>
      <p>{formatoDia(ventas.dia)}</p>
      <dl className="montos">
        <Grupos resumen={ventas} />
        <dt>Comisión del día</dt>
        <dd>{formatoPesos(ventas.entregados.comisionCentavos)}</dd>
      </dl>
      <NotaCancelados n={ventas.canceladosCobrados} />
    </section>
  )
}

function textoPago({ estado, fechaPago, plazoPago }) {
  if (estado !== 'PAGADO') return `Plazo de pago: ${formatoDia(plazoPago)}`
  return fechaPago ? `Pagado el ${formatoFechaHora(fechaPago)}` : 'No hay nada que pagar en este corte.'
}

function etiquetaPrincipal(pagado, recibe) {
  if (recibe) return pagado ? 'Pedimo te pagó' : 'Pedimo te paga'
  return pagado ? 'Comisión pagada' : 'Comisión por pagar'
}

function Corte({ corte }) {
  const pagado = corte.estado === 'PAGADO'
  // Con pedidos pagados con tarjeta, el dinero de los productos lo tiene Pedimo: puede tocarle pagar a Pedimo.
  const recibe = corte.pagoAlNegocioCentavos > 0
  const textoEstado = pagado ? 'Pagado' : recibe ? 'Por recibir' : 'Por pagar'
  return (
    <section className="tarjeta" aria-label="Corte semanal">
      <div className="fila">
        <h2>Corte semanal</h2>
        <Estado valor={corte.estimado ? 'ESTIMADO' : corte.estado}>{corte.estimado ? 'Estimado' : textoEstado}</Estado>
      </div>
      <p>Del {formatoDia(corte.periodoInicio)} al {formatoDia(corte.periodoFin)}</p>
      {corte.estimado && (
        <Aviso>Es un estimado: puede cambiar hasta que Pedimo haga el corte del domingo.</Aviso>
      )}
      <dl className="montos">
        <Grupos resumen={corte} />
      </dl>
      <NotaCancelados n={corte.canceladosCobrados} />
      <dl className="montos">
        <dt>Comisión de la semana</dt>
        <dd>{formatoPesos(corte.comisionCentavos)}</dd>
        <dt>Descuentos por reclamos</dt>
        <dd>{formatoPesos(corte.descuentosCentavos)}</dd>
        {corte.saldoAnteriorCentavos > 0 && (
          <>
            <dt>Saldo a favor del corte anterior</dt>
            <dd>{formatoPesos(corte.saldoAnteriorCentavos)}</dd>
          </>
        )}
        {corte.comidaTarjetaCentavos > 0 && (
          <>
            <dt>Productos pagados con tarjeta (los cobró Pedimo)</dt>
            <dd>{formatoPesos(corte.comidaTarjetaCentavos)}</dd>
          </>
        )}
      </dl>
      <dl className="montos montos-cierre">
        <dt className="monto-principal">{etiquetaPrincipal(pagado, recibe)}</dt>
        <dd className="monto-principal">{formatoPesos(recibe ? corte.pagoAlNegocioCentavos : corte.aPagarCentavos)}</dd>
        {corte.saldoAFavorCentavos > 0 && (
          <>
            <dt>Saldo a tu favor</dt>
            <dd>{formatoPesos(corte.saldoAFavorCentavos)}</dd>
          </>
        )}
      </dl>
      <p>{textoPago(corte)}</p>
    </section>
  )
}

export default function Ventas({ api }) {
  const [dia, setDia] = useState(() => diaLocal(new Date()))
  const semana = lunesDe(dia)
  const ventas = useConsulta(useCallback(() => api.obtenerVentas(dia), [api, dia]))
  const corte = useConsulta(useCallback(() => api.obtenerCorte(semana), [api, semana]))

  return (
    <>
      <label htmlFor="dia-ventas">Día</label>
      <input id="dia-ventas" type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
      <p className="nota">El corte es el de la semana de ese día.</p>
      <div className="rejilla">
        <div className="contenido">
          <EstadoConsulta consulta={ventas} />
          {ventas.datos && <VentasDelDia ventas={ventas.datos} />}
        </div>
        <div className="contenido">
          <EstadoConsulta consulta={corte} />
          {corte.datos && <Corte corte={corte.datos} />}
        </div>
      </div>
    </>
  )
}
