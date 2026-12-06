import { Bloqueo } from '../bloqueo.js'
import EstadoConsulta from '../restaurante/EstadoConsulta.jsx'

/**
 * Muestra el estado de la consulta y, con datos, su contenido. Las acciones de adentro quedan deshabilitadas
 * mientras recarga o si la recarga falló: con datos viejos se podría, por ejemplo, revertir lo recién guardado.
 */
export default function ConConsulta({ consulta, children }) {
  return (
    <div className="contenido" aria-busy={consulta.cargando}>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos !== undefined && (
        <Bloqueo value={consulta.cargando || Boolean(consulta.error)}>{children(consulta.datos)}</Bloqueo>
      )}
    </div>
  )
}
