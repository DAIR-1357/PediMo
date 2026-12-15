import { useCallback, useState } from 'react'
import { camposRestaurante, prepararRestaurante, textoEstadoAlta } from '../../admin/datos.js'
import Estado from '../../componentes/Estado.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { irA } from '../../rutas.js'
import ConConsulta from './ConConsulta.jsx'
import Eliminaciones from './Eliminaciones.jsx'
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
        <section className="tarjeta" aria-label="Nuevo negocio">
          <h2>Nuevo negocio</h2>
          <FormularioDatos
            campos={camposRestaurante()}
            textoGuardar="Dar de alta"
            alGuardar={crear}
            alCancelar={() => setAlta(false)}
          />
        </section>
      ) : (
        <button type="button" className="boton" onClick={() => setAlta(true)}>Nuevo negocio</button>
      )}
      <Eliminaciones api={api} recurso="restaurantes" />
      <ConConsulta consulta={consulta}>
        {(restaurantes) => (
          <>
            {restaurantes.length === 0 && <Vacio icono="restaurantes">Todavía no hay negocios.</Vacio>}
            <div className="rejilla">
              {restaurantes.map((r) => (
                <a key={r.id} className="tarjeta tarjeta-enlace" href={`#/admin/restaurantes/${r.id}`}>
                  <span className="fila">
                    <strong>{r.nombre}</strong>
                    <Estado valor={r.estado}>{textoEstadoAlta(r.estado)}</Estado>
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
