import Aviso from '../../componentes/Aviso.jsx'
import Estado from '../../componentes/Estado.jsx'
import { formatoPesos } from '../../formato.js'
import FormularioMotivo from '../FormularioMotivo.jsx'
import Confirmacion from './Confirmacion.jsx'

/**
 * Cada negocio maneja su menú desde su cuenta. Aquí solo se quita de la app lo que no se puede vender.
 * @param ocultar (productoId, motivo) => Promise. Con motivo null se vuelve a mostrar
 */
export default function Menu({ productos, ocultar }) {
  return (
    <section className="formulario" aria-label="Menú">
      <h2>Menú</h2>
      <p className="nota">El negocio maneja su menú desde su cuenta. Quita de la app lo que no se puede vender, como medicamentos con receta.</p>
      {productos.length === 0 && <p className="nota">Sin productos todavía: el negocio no puede registrar pedidos.</p>}
      <ul className="lista rejilla">
        {productos.map((p) => (
          <li key={`${p.id}-${p.ocultoMotivo}`} className="tarjeta">
            <div className="fila">
              <strong>{p.nombre}</strong>
              {p.activo ? <strong>{formatoPesos(p.precioCentavos)}</strong> : <Estado valor="BAJA">Desactivado</Estado>}
            </div>
            {p.esAlcohol && <p className="nota">Es alcohol</p>}
            {p.ocultoMotivo === null ? (
              <FormularioMotivo
                textoAbrir={`Quitar ${p.nombre} de la app`}
                pregunta="¿Por qué no se puede vender? Lo lee el negocio."
                textoConfirmar="Quitar de la app"
                alConfirmar={(motivo) => ocultar(p.id, motivo)}
              />
            ) : (
              <>
                <Aviso>Quitado de la app: {p.ocultoMotivo}</Aviso>
                <Confirmacion
                  textoAbrir={`Mostrar ${p.nombre} en la app`}
                  pregunta="Los clientes lo podrán pedir otra vez."
                  textoConfirmar="Confirmar que se muestra"
                  alConfirmar={() => ocultar(p.id, null)}
                />
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
