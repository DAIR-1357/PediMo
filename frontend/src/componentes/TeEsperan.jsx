import Aviso from './Aviso.jsx'
import { textoFalta, useFalta } from '../useFalta.js'

/** Al cliente: el repartidor está afuera y no lo encuentra. @param hasta ISO */
export default function TeEsperan({ hasta }) {
  const falta = useFalta(hasta)
  return (
    <Aviso tipo="error" role="alert">
      <strong>El repartidor está afuera.</strong> Sal por tu pedido con tu clave.{' '}
      {falta > 0 ? `Te espera ${textoFalta(falta)} minutos más.` : 'Ya terminó el tiempo de espera y puede cancelarse.'}
    </Aviso>
  )
}
