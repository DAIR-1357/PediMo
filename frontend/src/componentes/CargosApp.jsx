import { formatoPesos } from '../formato.js'

/** Renglones de cuota de servicio y propina, dentro de un <dl className="montos">. Sin ellas no muestra nada. */
export default function CargosApp({ cuotaServicioCentavos: cuota = 0, propinaCentavos: propina = 0 }) {
  return (
    <>
      {cuota > 0 && (
        <>
          <dt>Cuota de servicio</dt>
          <dd>{formatoPesos(cuota)}</dd>
        </>
      )}
      {propina > 0 && (
        <>
          <dt>Propina</dt>
          <dd>{formatoPesos(propina)}</dd>
        </>
      )}
    </>
  )
}
