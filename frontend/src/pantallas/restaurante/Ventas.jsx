import { useCallback, useState } from 'react'
import { diaLocal } from '../../cierre.js'
import Aviso from '../../componentes/Aviso.jsx'
import CargosCorte, { NotaReembolsos } from '../../componentes/CargosCorte.jsx'
import Estado from '../../componentes/Estado.jsx'
import Icono from '../../componentes/Icono.jsx'
import { formatoFechaHora, formatoPesos } from '../../formato.js'
import { contarPedidos, formatoDia, lunesDe, sumarDias } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import BotonArchivo from './BotonArchivo.jsx'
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

/** Con tarjeta y cancelados ya recogidos, o por el cliente con cargo: Pedimo los paga. */
function NotaCancelados({ n }) {
  return n > 0 && <p className="nota">Las ventas incluyen {contarPedidos(n)} con tarjeta que no se entregó. Pedimo te paga los productos completos o, si el cliente canceló antes de que se recogiera, la parte que pagó.</p>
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

function etiquetaPrincipal({ ivaCentavos = 0, cargosCentavos = 0, retencionIsrCentavos = 0, retencionIvaCentavos = 0 }, pagado, recibe) {
  if (recibe) return pagado ? 'Pedimo te pagó' : 'Pedimo te paga'
  const soloComision = ivaCentavos + cargosCentavos + retencionIsrCentavos + retencionIvaCentavos === 0
  if (soloComision) return pagado ? 'Comisión pagada' : 'Comisión por pagar'
  return pagado ? 'Total pagado' : 'Total por pagar'
}

function Corte({ corte, descargar }) {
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
        <CargosCorte corte={corte} etiquetaComision="Comisión de la semana" />
      </dl>
      <NotaReembolsos cargos={corte.cargos} />
      {corte.retencionIsrCentavos + corte.retencionIvaCentavos > 0 && (
        <p className="nota">Los impuestos retenidos se entregan al SAT a tu nombre. Guarda el PDF del corte para tu contador.</p>
      )}
      <dl className="montos montos-cierre">
        <dt className="monto-principal">{etiquetaPrincipal(corte, pagado, recibe)}</dt>
        <dd className="monto-principal">{formatoPesos(recibe ? corte.pagoAlNegocioCentavos : corte.aPagarCentavos)}</dd>
        {corte.saldoAFavorCentavos > 0 && (
          <>
            <dt>Saldo a tu favor</dt>
            <dd>{formatoPesos(corte.saldoAFavorCentavos)}</dd>
          </>
        )}
      </dl>
      <p>{textoPago(corte)}</p>
      {!corte.estimado && <BotonArchivo pedir={() => descargar(corte.periodoInicio)}>Descargar corte en PDF</BotonArchivo>}
    </section>
  )
}

/** Para el contador o para abrirlo en Excel. Empieza con la semana que se está viendo. */
function DescargarPedidos({ semana, descargar }) {
  const [desde, setDesde] = useState(semana)
  const [hasta, setHasta] = useState(() => sumarDias(semana, 6))
  return (
    <section className="tarjeta" aria-label="Descargar pedidos">
      <h2>Descargar pedidos</h2>
      <p className="nota">Una hoja para Excel con cada pedido y su comisión, sin datos de los clientes. Hasta 92 días.</p>
      <div className="botones">
        <div className="campo">
          <label htmlFor="pedidos-desde">Desde</label>
          <input id="pedidos-desde" type="date" value={desde} onChange={(e) => e.target.value && setDesde(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="pedidos-hasta">Hasta</label>
          <input id="pedidos-hasta" type="date" value={hasta} onChange={(e) => e.target.value && setHasta(e.target.value)} />
        </div>
      </div>
      <BotonArchivo pedir={() => descargar(desde, hasta)}>Descargar pedidos</BotonArchivo>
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
      <nav className="enlaces" aria-label="Más sobre tus ventas">
        <a className="volver" href="#/restaurante/analisis"><Icono nombre="reportes" />Cómo va tu negocio</a>
        <a className="volver" href="#/restaurante/opiniones"><Icono nombre="clientes" />Opiniones</a>
        <a className="volver" href="#/restaurante/facturas"><Icono nombre="facturas" />Facturas</a>
      </nav>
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
          {corte.datos && <Corte corte={corte.datos} descargar={api.descargarCorte} />}
        </div>
      </div>
      <DescargarPedidos key={semana} semana={semana} descargar={api.descargarPedidos} />
    </>
  )
}
