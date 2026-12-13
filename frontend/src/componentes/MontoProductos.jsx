import { formatoPesos } from '../formato.js'

/** Renglón de productos, dentro de un <dl className="montos">. Con promoción: precio normal y descuento por separado. */
export default function MontoProductos({ montoComidaCentavos, descuentoCentavos = 0 }) {
  return (
    <>
      <dt>Productos</dt>
      <dd>{formatoPesos(montoComidaCentavos + descuentoCentavos)}</dd>
      {descuentoCentavos > 0 && (
        <>
          <dt>Descuento</dt>
          <dd>{formatoPesos(-descuentoCentavos)}</dd>
        </>
      )}
    </>
  )
}
