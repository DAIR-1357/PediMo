import { Fragment } from 'react'
import { formatoPesos } from '../formato.js'

/**
 * Renglones de lo que suma y resta la app, dentro de un <dl className="montos">. Lo que esté en $0 no se muestra.
 * @param cupon su código, si se conoce
 */
export default function CargosApp({
  cuotaServicioCentavos: cuota = 0, cargoPrioridadCentavos: prioridad = 0, propinaCentavos: propina = 0, descuentoCuponCentavos: descuento = 0, cupon,
}) {
  const renglones = [
    ['Cuota de servicio', cuota],
    ['Entrega prioritaria', prioridad],
    ['Propina', propina],
    [cupon ? `Cupón ${cupon}` : 'Cupón de Pedimo', -descuento],
  ]
  return renglones.map(([etiqueta, centavos]) => centavos !== 0 && (
    <Fragment key={etiqueta}>
      <dt>{etiqueta}</dt>
      <dd>{formatoPesos(centavos)}</dd>
    </Fragment>
  ))
}
