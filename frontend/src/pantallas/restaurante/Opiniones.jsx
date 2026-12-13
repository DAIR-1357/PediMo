import Calificacion from '../../componentes/Calificacion.jsx'
import Icono from '../../componentes/Icono.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoMes } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import ConConsulta from '../admin/ConConsulta.jsx'

/** Lo que escribieron los clientes, sin decir quién. Solo la abre el dueño. */
export default function Opiniones({ api }) {
  const consulta = useConsulta(api.obtenerOpiniones)
  return (
    <>
      <a className="volver" href="#/restaurante/ventas"><Icono nombre="volver" />Volver a ventas</a>
      <ConConsulta consulta={consulta}>
        {({ resumen, comentarios }) =>
          resumen === null ? (
            <Vacio icono="clientes">Aquí verás tu calificación y los comentarios cuando tengas 5 calificaciones.</Vacio>
          ) : (
            <>
              <section className="tarjeta" aria-label="Tu calificación">
                <h2>Tu calificación</h2>
                <Calificacion {...resumen} />
                <p className="nota">Es la que ven los clientes en la app.</p>
              </section>
              {comentarios.length === 0 && <Vacio icono="clientes">Todavía no hay comentarios.</Vacio>}
              <ul className="lista">
                {comentarios.map((c, i) => (
                  <li key={i} className="tarjeta">
                    <div className="fila">
                      <span>{c.estrellas === 1 ? '1 estrella' : `${c.estrellas} estrellas`}</span>
                      <span className="nota">{formatoMes(c.mes)}</span>
                    </div>
                    <p className="texto-libre">{c.comentario}</p>
                  </li>
                ))}
              </ul>
              <p className="nota">No mostramos el nombre ni el pedido, para que los clientes opinen con confianza. Si un comentario te ofende, repórtalo en Ayuda y soporte.</p>
            </>
          )
        }
      </ConConsulta>
    </>
  )
}
