import { formatoPesos } from '../formato.js'

/**
 * El total de un pedido, dentro de un <dl className="montos">. Si se usó saldo, también cuánto y lo que queda por pagar.
 * @param etiqueta la del total sin saldo. @param porPagar la de lo que queda, si se usó saldo
 */
export default function TotalConSaldo({ totalCentavos, saldoUsadoCentavos = 0, etiqueta = 'Total', porPagar }) {
  const conSaldo = saldoUsadoCentavos > 0
  return (
    <>
      {conSaldo && (
        <>
          <dt>Total</dt>
          <dd>{formatoPesos(totalCentavos)}</dd>
          <dt>Saldo a favor usado</dt>
          <dd>{formatoPesos(-saldoUsadoCentavos)}</dd>
        </>
      )}
      <dt className="monto-principal">{conSaldo ? porPagar : etiqueta}</dt>
      <dd className="monto-principal">{formatoPesos(totalCentavos - saldoUsadoCentavos)}</dd>
    </>
  )
}
