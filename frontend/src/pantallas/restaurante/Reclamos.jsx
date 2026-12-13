import Estado from '../../componentes/Estado.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { formatoDia, textoEstadoReclamo } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import EstadoConsulta from './EstadoConsulta.jsx'

export default function Reclamos({ api }) {
  const consulta = useConsulta(api.obtenerReclamos)

  return (
    <>
      <p className="nota">Pedimo revisa los reclamos. Los aprobados se descuentan de tu corte.</p>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos?.length === 0 && <Vacio icono="reclamos">No tienes reclamos.</Vacio>}
      <div className="rejilla">
        {consulta.datos?.map((r) => (
          <article key={r.id} className="tarjeta">
            <div className="fila">
              <h2>Pedido {r.pedidoId}</h2>
              <Estado valor={r.estado}>{textoEstadoReclamo(r.estado)}</Estado>
            </div>
            <p>{formatoDia(r.diaPedido)}</p>
            <p>{r.motivo}</p>
            <p className="nota">Evidencia: {r.evidencia}</p>
            <dl className="montos">
              <dt>Monto a descontar</dt>
              <dd>{formatoPesos(r.montoDescontarCentavos)}</dd>
            </dl>
            {r.semanaCorte && <p className="nota">Descontado en el corte de la semana del {formatoDia(r.semanaCorte)}</p>}
          </article>
        ))}
      </div>
    </>
  )
}
