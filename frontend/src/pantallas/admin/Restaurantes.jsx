import { useCallback, useState } from 'react'
import { camposRestaurante, prepararRestaurante, textoEstadoAlta } from '../../admin/datos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { irA } from '../../rutas.js'
import ConConsulta from './ConConsulta.jsx'
import FormularioDatos from './FormularioDatos.jsx'

export default function Restaurantes({ api }) {
  const [alta, setAlta] = useState(false)
  const consulta = useConsulta(useCallback(() => api.obtenerRestaurantes(), [api]))

  async function crear(valores) {
    const { id } = await api.crearRestaurante(prepararRestaurante(valores))
    irA(`#/admin/restaurantes/${id}`) // sigue el menú
  }

  return (
    <>
      {alta ? (
        <section className="tarjeta" aria-label="Nuevo restaurante">
          <h2>Nuevo restaurante</h2>
          <FormularioDatos
            campos={camposRestaurante()}
            textoGuardar="Dar de alta"
            alGuardar={crear}
            alCancelar={() => setAlta(false)}
          />
        </section>
      ) : (
        <button type="button" className="boton" onClick={() => setAlta(true)}>Nuevo restaurante</button>
      )}
      <ConConsulta consulta={consulta}>
        {(restaurantes) => (
          <>
            {restaurantes.length === 0 && <p className="vacio">Todavía no hay restaurantes.</p>}
            <div className="rejilla">
              {restaurantes.map((r) => (
                <a key={r.id} className="tarjeta tarjeta-enlace" href={`#/admin/restaurantes/${r.id}`}>
                  <span className="fila">
                    <strong>{r.nombre}</strong>
                    <span className={r.estado === 'ACTIVO' ? 'estado' : 'estado estado-inactivo'}>{textoEstadoAlta(r.estado)}</span>
                  </span>
                  <span>{r.direccion}</span>
                  <span className="nota">Número {r.id}. Comisión {r.comisionPorcentaje}%</span>
                </a>
              ))}
            </div>
          </>
        )}
      </ConConsulta>
    </>
  )
}
