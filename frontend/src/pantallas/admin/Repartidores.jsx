import { useCallback, useState } from 'react'
import { camposRepartidor, prepararRepartidor, textoEstadoAlta } from '../../admin/datos.js'
import Estado from '../../componentes/Estado.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { irA } from '../../rutas.js'
import ConConsulta from './ConConsulta.jsx'
import Eliminaciones from './Eliminaciones.jsx'
import FormularioDatos from './FormularioDatos.jsx'

export default function Repartidores({ api }) {
  const [alta, setAlta] = useState(false)
  const consulta = useConsulta(useCallback(() => api.obtenerRepartidores(), [api]))

  async function crear(valores) {
    if (valores.ine.trim() === '') throw new Error('Escribe la INE')
    const { id } = await api.crearRepartidor(prepararRepartidor(valores))
    irA(`#/admin/repartidores/${id}`)
  }

  return (
    <>
      {alta ? (
        <section className="tarjeta" aria-label="Nuevo repartidor">
          <h2>Nuevo repartidor</h2>
          <FormularioDatos
            campos={camposRepartidor()}
            textoGuardar="Dar de alta"
            alGuardar={crear}
            alCancelar={() => setAlta(false)}
          />
        </section>
      ) : (
        <button type="button" className="boton" onClick={() => setAlta(true)}>Nuevo repartidor</button>
      )}
      <Eliminaciones api={api} recurso="repartidores" />
      <ConConsulta consulta={consulta}>
        {(repartidores) => (
          <>
            {repartidores.length === 0 && <Vacio icono="repartidores">Todavía no hay repartidores.</Vacio>}
            <div className="rejilla">
              {repartidores.map((r) => (
                <a key={r.id} className="tarjeta tarjeta-enlace" href={`#/admin/repartidores/${r.id}`}>
                  <span className="fila">
                    <strong>{r.nombre}</strong>
                    <Estado valor={r.estado}>{textoEstadoAlta(r.estado)}</Estado>
                  </span>
                  <span>{r.telefono}</span>
                  {r.estado === 'ACTIVO' && <span>{r.disponible ? 'Disponible' : 'No disponible'}</span>}
                  <span className="nota">Número {r.id}</span>
                </a>
              ))}
            </div>
          </>
        )}
      </ConConsulta>
    </>
  )
}
