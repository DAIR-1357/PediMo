import { consultarPlataforma, ENLACE_APP } from '../plataforma.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import Aviso from './Aviso.jsx'

/** Solo avisa: con una versión vieja se puede seguir trabajando y enviar los cambios pendientes. */
export default function AvisoActualizar() {
  const { datos } = useConsulta(consultarPlataforma)
  if (!datos?.actualizar) return null
  return (
    <Aviso tipo="alerta" role="status">
      Hay una versión nueva de Pedimo. {ENLACE_APP ? <a href={ENLACE_APP} target="_blank" rel="noreferrer">Actualizar</a> : 'Pídela al administrador.'}
    </Aviso>
  )
}
