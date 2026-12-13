import { useCallback, useId, useRef, useState } from 'react'
import Estado from '../../componentes/Estado.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoFechaHora } from '../../formato.js'
import { enlacePunto } from '../../repartidor/navegacion.js'
import { formatoDia } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { enlaceRespuesta, textoCategoria, textoEstadoReporte } from '../../soporte.js'
import { useBloqueo } from '../bloqueo.js'
import { useAccion } from '../useAccion.js'
import ChatPedido from './ChatPedido.jsx'
import ConConsulta from './ConConsulta.jsx'
import Fotos from './Fotos.jsx'

const FILTROS = [['ABIERTO', 'En revisión'], ['RESUELTO', 'Resueltos'], ['', 'Todos']]
const ROLES = { REPARTIDOR: ['Repartidor', 'repartidores'], RESTAURANTE: ['Negocio', 'restaurantes'], CLIENTE: ['Cliente', null] }

function Resolver({ alResolver }) {
  const campo = useRef(null)
  const id = useId()
  const bloqueado = useBloqueo()
  const { ocupado, error, ejecutar } = useAccion()

  function enviar(evento) {
    evento.preventDefault()
    const respuesta = campo.current.value
    ejecutar(() => alResolver(respuesta))
  }

  return (
    <form className="formulario" onSubmit={enviar}>
      <label htmlFor={id}>Respuesta. La verá quien reportó.</label>
      <textarea id={id} ref={campo} rows={2} maxLength={1000} aria-invalid={error !== null} />
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="submit" className="boton" disabled={ocupado || bloqueado}>Marcar resuelto</button>
    </form>
  )
}

function Reporte({ reporte: r, resolver, api }) {
  const [rol, ruta] = ROLES[r.autor.rol]
  return (
    <li className="tarjeta">
      <div className="fila">
        <h2>Reporte {r.id}</h2>
        <Estado valor={r.estado}>{textoEstadoReporte(r.estado)}</Estado>
      </div>
      <div>
        <p><strong>{textoCategoria(r.categoria)}</strong></p>
        <p>{rol}: {ruta ? <a href={`#/admin/${ruta}/${r.autor.id}`}>{r.autor.nombre}</a> : r.autor.nombre}</p>
        {r.pedidoId && <p>Pedido {r.pedidoId}, {formatoDia(r.diaPedido)}</p>}
      </div>
      <p className="texto-libre">{r.descripcion}</p>
      {r.ubicacion && <a className="boton boton-secundario" href={enlacePunto(r.ubicacion)} target="_blank" rel="noreferrer">Ver dónde estaba</a>}
      <Fotos fotos={r.fotos} api={api} />
      {r.tieneChat && <ChatPedido pedidoId={r.pedidoId} obtener={api.obtenerChat} />}
      <p className="nota">Enviado el {formatoFechaHora(r.creadoEn)}</p>
      {r.autor.telefono && (
        <a className="boton boton-secundario" href={enlaceRespuesta(r)} target="_blank" rel="noreferrer">Escribir por WhatsApp</a>
      )}
      {r.estado === 'ABIERTO' ? (
        <Resolver alResolver={(respuesta) => resolver(r.id, respuesta)} />
      ) : (
        <>
          <p className="texto-libre"><strong>Respuesta:</strong> {r.respuesta}</p>
          <p className="nota">Resuelto el {formatoFechaHora(r.resueltoEn)}</p>
        </>
      )}
    </li>
  )
}

export default function SoporteAdmin({ api }) {
  const [estado, setEstado] = useState('ABIERTO')
  const consulta = useConsulta(useCallback(() => api.obtenerReportesSoporte(estado), [api, estado]))

  async function resolver(id, respuesta) {
    await api.resolverReporteSoporte(id, respuesta)
    consulta.recargar()
  }

  return (
    <>
      <label htmlFor="filtro-soporte">Mostrar</label>
      <select id="filtro-soporte" value={estado} onChange={(e) => setEstado(e.target.value)}>
        {FILTROS.map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
      </select>
      <p className="nota">Para descontar dinero a un negocio, registra un reclamo desde <a href="#/admin/pedidos">Pedidos</a>. A un cliente, el dinero se le devuelve aparte.</p>
      <ConConsulta consulta={consulta}>
        {(reportes) => (
          <>
            {reportes.length === 0 && <Vacio icono="soporte">No hay reportes que mostrar.</Vacio>}
            <ul className="lista rejilla">
              {reportes.map((r) => <Reporte key={`${r.id}-${r.estado}`} reporte={r} resolver={resolver} api={api} />)}
            </ul>
          </>
        )}
      </ConConsulta>
    </>
  )
}
