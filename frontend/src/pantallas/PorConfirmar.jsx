import BarraAccion from '../componentes/BarraAccion.jsx'
import { textoFalta, useFalta } from '../useFalta.js'
import { useAccion } from './useAccion.js'

/** Pedido que se le asignó en automático: falta que diga que va. Ocupa el lugar de "Marcar recogido". */
export default function PorConfirmar({ hasta, confirmar }) {
  const { ocupado, error, ejecutar } = useAccion()
  const falta = useFalta(hasta)
  return (
    <BarraAccion>
      <p>
        <strong>Te asignamos este pedido. </strong>
        {falta > 0 ? <>Confirma en <span role="timer">{textoFalta(falta)}</span> o pasa a otro repartidor.</> : 'Se terminó el tiempo: quizá ya pasó a otro repartidor.'}
      </p>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="button" className="boton" disabled={ocupado} onClick={() => ejecutar(confirmar)}>Voy por él</button>
    </BarraAccion>
  )
}
