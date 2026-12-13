import { formatoPesos } from '../formato.js'

/** Precio de un producto. Con promoción, también el original tachado y el descuento. */
export default function Precio({ precioCentavos, precioListaCentavos = null, descuentoPorcentaje = null }) {
  if (precioListaCentavos === null) return <strong>{formatoPesos(precioCentavos)}</strong>
  return (
    <span className="precio">
      <strong>{formatoPesos(precioCentavos)}</strong>
      <del aria-label={`Antes ${formatoPesos(precioListaCentavos)}`}>{formatoPesos(precioListaCentavos)}</del>
      {descuentoPorcentaje !== null && <span className="etiqueta-promocion">−{descuentoPorcentaje}%</span>}
    </span>
  )
}
