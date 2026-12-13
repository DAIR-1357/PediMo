import { enlaceRechazo } from '../../admin/activacion.js'
import Aviso from '../../componentes/Aviso.jsx'
import { ubicacionWeb } from '../../plataforma.js'
import { useAccion } from '../useAccion.js'

/**
 * Aviso de una solicitud recién rechazada, listo para enviarse desde el WhatsApp del administrador.
 * @param rechazo { nombre, telefono, motivo }
 * @param alAvisar guarda que ya se avisó y cierra
 * @param alTerminar cierra sin marcarlo
 */
export default function AvisoRechazo({ rechazo, alAvisar, alTerminar }) {
  const { ocupado, error, ejecutar } = useAccion()
  return (
    <>
      <p>Avisa a {rechazo.nombre} por qué no se aprobó, al WhatsApp {rechazo.telefono}.</p>
      <a className="boton" href={enlaceRechazo(rechazo, ubicacionWeb())} target="_blank" rel="noreferrer">
        Enviar por WhatsApp
      </a>
      <Aviso role="status">
        Revisa el chat y el mensaje antes de enviar. Pedimo no sabe si lo enviaste: toca "Ya lo envié" después de hacerlo.
        Si lo dejas para después, queda en Rechazadas como "Sin avisar".
      </Aviso>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={() => ejecutar(alAvisar)}>Ya lo envié</button>
      <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={alTerminar}>Volver a solicitudes</button>
    </>
  )
}
