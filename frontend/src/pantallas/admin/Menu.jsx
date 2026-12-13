import Estado from '../../componentes/Estado.jsx'
import { formatoPesos } from '../../formato.js'

/** Solo lectura: cada negocio maneja su menú desde su cuenta. */
export default function Menu({ productos }) {
  return (
    <section className="formulario" aria-label="Menú">
      <h2>Menú</h2>
      <p className="nota">El negocio maneja su menú desde su cuenta.</p>
      {productos.length === 0 && <p className="nota">Sin productos todavía: el negocio no puede registrar pedidos.</p>}
      <ul className="lista rejilla">
        {productos.map((p) => (
          <li key={p.id} className="tarjeta">
            <div className="fila">
              <strong>{p.nombre}</strong>
              {p.activo ? <strong>{formatoPesos(p.precioCentavos)}</strong> : <Estado valor="BAJA">Desactivado</Estado>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
