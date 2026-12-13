import { useCallback, useState } from 'react'
import Estado from '../../componentes/Estado.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoFechaHora, formatoPesos } from '../../formato.js'
import { formatoDia, textoEstadoReclamo } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import FormularioMotivo from '../FormularioMotivo.jsx'
import ConConsulta from './ConConsulta.jsx'
import Confirmacion from './Confirmacion.jsx'

const FILTROS = [['ABIERTO', 'En revisión'], ['APROBADO', 'Aprobados'], ['RECHAZADO', 'Rechazados'], ['', 'Todos']]

function Reclamo({ reclamo: r, aprobar, rechazar }) {
  return (
    <li className="tarjeta">
      <div className="fila">
        <h2>Reclamo {r.id}</h2>
        <Estado valor={r.estado}>{textoEstadoReclamo(r.estado)}</Estado>
      </div>
      <div>
        <p><strong>{r.restaurante.nombre}</strong></p>
        <p>Pedido {r.pedidoId}, {formatoDia(r.diaPedido)}</p>
      </div>
      <p>Motivo: {r.motivo}</p>
      <p>Evidencia: {r.evidencia}</p>
      <dl className="montos">
        <dt>Monto a descontar</dt>
        <dd>{formatoPesos(r.montoDescontarCentavos)}</dd>
      </dl>
      <p className="nota">Creado el {formatoFechaHora(r.creadoEn)}</p>
      {r.estado === 'APROBADO' && (
        <p className="nota">
          {r.semanaCorte ? `Descontado en el corte de la semana del ${formatoDia(r.semanaCorte)}` : 'Se descuenta al generar el corte que le toca.'}
        </p>
      )}
      {r.estado === 'ABIERTO' && (
        <>
          <Confirmacion
            textoAbrir="Aprobar"
            pregunta={`Se descontarán ${formatoPesos(r.montoDescontarCentavos)} al negocio en su corte. No se puede revertir.`}
            textoConfirmar="Confirmar aprobación"
            alConfirmar={() => aprobar(r.id)}
          />
          <FormularioMotivo
            textoAbrir="Rechazar"
            pregunta="Motivo del rechazo. No se puede revertir."
            textoConfirmar="Confirmar rechazo"
            alConfirmar={(motivo) => rechazar(r.id, motivo)}
          />
        </>
      )}
    </li>
  )
}

export default function ReclamosAdmin({ api }) {
  const [estado, setEstado] = useState('ABIERTO')
  const consulta = useConsulta(useCallback(() => api.obtenerReclamos(estado), [api, estado]))
  const { recargar } = consulta

  async function aprobar(id) {
    await api.aprobarReclamo(id)
    recargar()
  }
  async function rechazar(id, motivo) {
    await api.rechazarReclamo(id, motivo)
    recargar()
  }

  return (
    <>
      <label htmlFor="filtro-reclamos">Mostrar</label>
      <select id="filtro-reclamos" value={estado} onChange={(e) => setEstado(e.target.value)}>
        {FILTROS.map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
      </select>
      <p className="nota">Para registrar un reclamo, busca el pedido en <a href="#/admin/pedidos">Pedidos</a>.</p>
      <ConConsulta consulta={consulta}>
        {(reclamos) => (
          <>
            {reclamos.length === 0 && <Vacio icono="reclamos">No hay reclamos que mostrar.</Vacio>}
            <ul className="lista rejilla">
              {reclamos.map((r) => <Reclamo key={`${r.id}-${r.estado}`} reclamo={r} aprobar={aprobar} rechazar={rechazar} />)}
            </ul>
          </>
        )}
      </ConConsulta>
    </>
  )
}
