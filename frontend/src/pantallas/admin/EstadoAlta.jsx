import { textoEstadoAlta } from '../../admin/datos.js'
import Estado from '../../componentes/Estado.jsx'
import FormularioMotivo from '../FormularioMotivo.jsx'
import Confirmacion from './Confirmacion.jsx'

/** Suspender, dar de baja o reactivar a un restaurante o repartidor. cambiar({ estado, motivo? }) llama al servidor. */
export default function EstadoAlta({ estado, efecto, cambiar }) {
  return (
    // Con key, los formularios se cierran cuando el estado cambia.
    <section className="tarjeta" aria-label="Estado" key={estado}>
      <div className="fila">
        <h2>Estado</h2>
        <Estado valor={estado}>{textoEstadoAlta(estado)}</Estado>
      </div>
      <p className="nota">{efecto}</p>
      {estado === 'ACTIVO' ? (
        <FormularioMotivo
          textoAbrir="Suspender"
          pregunta="Motivo de la suspensión"
          textoConfirmar="Confirmar suspensión"
          alConfirmar={(motivo) => cambiar({ estado: 'SUSPENDIDO', motivo })}
        />
      ) : (
        <Confirmacion
          textoAbrir="Reactivar"
          pregunta="Podrá volver a usar Pedimo."
          textoConfirmar="Confirmar reactivación"
          alConfirmar={() => cambiar({ estado: 'ACTIVO' })}
        />
      )}
      {estado !== 'BAJA' && (
        <FormularioMotivo
          textoAbrir="Dar de baja"
          pregunta="Motivo de la baja"
          textoConfirmar="Confirmar baja"
          alConfirmar={(motivo) => cambiar({ estado: 'BAJA', motivo })}
        />
      )}
    </section>
  )
}
