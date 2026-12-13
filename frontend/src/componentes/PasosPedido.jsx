import { PASOS } from '../etapas.js'

/** Barra de pasos del pedido para el cliente. @param paso índice en pasos; null no la muestra. */
export default function PasosPedido({ paso, pasos = PASOS }) {
  if (paso === null) return null
  return (
    <ol className="pasos" aria-label="Avance del pedido">
      {pasos.map((nombre, i) => (
        <li key={nombre} className={i < paso ? 'paso paso-hecho' : i === paso ? 'paso paso-actual' : 'paso'} aria-current={i === paso ? 'step' : undefined}>
          {nombre}
        </li>
      ))}
    </ol>
  )
}
