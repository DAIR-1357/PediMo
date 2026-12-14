import { Fragment } from 'react'
import { formatoPesos } from '../formato.js'

/** Renglones de un <dl className="montos">. Los que están en $0 o faltan no se muestran. @param filas [[etiqueta, centavos]] */
export default function Renglones({ filas }) {
  return filas.map(([etiqueta, centavos = 0]) => centavos !== 0 && (
    <Fragment key={etiqueta}>
      <dt>{etiqueta}</dt>
      <dd>{formatoPesos(centavos)}</dd>
    </Fragment>
  ))
}
