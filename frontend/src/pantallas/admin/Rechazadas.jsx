import { useCallback } from 'react'
import { enlaceRechazo } from '../../admin/activacion.js'
import Estado from '../../componentes/Estado.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoFechaHora } from '../../formato.js'
import { ubicacionWeb } from '../../plataforma.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { useAccion } from '../useAccion.js'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'

function Rechazada({ solicitud: s, marcar }) {
  const { ocupado, error, ejecutar } = useAccion()
  const avisada = s.avisadaEn !== null

  return (
    <section className="tarjeta" aria-label={`Solicitud rechazada de ${s.nombre}`}>
      <p className="fila">
        <strong>{s.nombre}</strong>
        <Estado valor={s.tipo}>{s.tipo === 'REPARTIDOR' ? 'Repartidor' : 'Negocio'}</Estado>
      </p>
      <p>WhatsApp: {s.telefono}</p>
      <p>Motivo: {s.motivo}</p>
      <p className="nota">
        Rechazada el {formatoFechaHora(s.rechazadaEn)}{s.veces > 1 && `. Rechazada ${s.veces} veces`}
      </p>
      <p className={avisada ? 'nota' : 'aviso aviso-alerta'}>
        {avisada ? `Avisado por WhatsApp el ${formatoFechaHora(s.avisadaEn)}` : 'Sin avisar'}
      </p>
      {/* El mensaje pide enviar otra solicitud: si ya la envió, no se ofrece. */}
      {s.otraPendiente ? <p className="aviso">Ya envió otra solicitud: está por revisar.</p> : (
        <a className={avisada ? 'boton boton-secundario' : 'boton'} href={enlaceRechazo(s, ubicacionWeb())} target="_blank" rel="noreferrer">
          {avisada ? 'Enviar otra vez por WhatsApp' : 'Enviar por WhatsApp'}
        </a>
      )}
      {error && <p className="texto-error" role="alert">{error}</p>}
      <Boton clase="boton-secundario" disabled={ocupado} onClick={() => ejecutar(() => marcar(s.id, !avisada))}>
        {avisada ? 'Marcar como sin avisar' : 'Ya lo envié'}
      </Boton>
    </section>
  )
}

/** Último rechazo de cada persona. Sale de la lista cuando se aprueba una solicitud posterior suya. */
export default function Rechazadas({ api, filtro }) {
  const consulta = useConsulta(useCallback(() => api.obtenerRechazadas(), [api]))
  const { recargar } = consulta

  async function marcar(id, avisado) {
    await api.marcarAvisoRechazo(id, avisado)
    recargar()
  }

  return (
    <>
      {filtro}
      <ConConsulta consulta={consulta}>
        {(solicitudes) => (
          <>
            {solicitudes.length === 0 && <Vacio icono="solicitudes">No hay solicitudes rechazadas.</Vacio>}
            <div className="rejilla">
              {solicitudes.map((s) => <Rechazada key={s.id} solicitud={s} marcar={marcar} />)}
            </div>
          </>
        )}
      </ConConsulta>
    </>
  )
}
