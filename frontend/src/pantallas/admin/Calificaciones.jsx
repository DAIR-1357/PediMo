import { useCallback } from 'react'
import Calificacion from '../../componentes/Calificacion.jsx'
import { formatoFechaHora } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import EstadoConsulta from '../restaurante/EstadoConsulta.jsx'

/** Lo que opinan los clientes, con sus comentarios. @param tipo 'restaurantes' o 'repartidores' */
export default function Calificaciones({ api, tipo, id }) {
  const consulta = useConsulta(useCallback(() => api.obtenerCalificaciones(tipo, id), [api, tipo, id]))
  const c = consulta.datos
  return (
    <section className="tarjeta" aria-label="Calificaciones">
      <h2>Calificaciones</h2>
      <EstadoConsulta consulta={consulta} />
      {c && (c.resumen ? <Calificacion {...c.resumen} /> : <p className="nota">Todavía no tiene calificaciones.</p>)}
      {c?.recientes.length > 0 && (
        <details>
          <summary>Ver las últimas {c.recientes.length}</summary>
          <ul className="lista">
            {c.recientes.map((r) => (
              <li key={r.pedidoId}>
                <p>Pedido {r.pedidoId}. Negocio: {r.negocio} de 5{r.entrega !== null && `. Entrega: ${r.entrega} de 5`}</p>
                {r.comentario && <p className="texto-libre">{r.comentario}</p>}
                <p className="nota">{formatoFechaHora(r.creadaEn)}</p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
