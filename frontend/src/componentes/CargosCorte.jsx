import { formatoPesos } from '../formato.js'
import Renglones from './Renglones.jsx'

/**
 * De qué se compone un corte, dentro de un <dl className="montos">: primero lo que paga el negocio y después lo que tiene a favor.
 * Lo nuevo solo aparece si lo hay.
 */
export default function CargosCorte({ corte: c, etiquetaComision }) {
  return (
    <>
      <dt>{etiquetaComision}</dt>
      <dd>{formatoPesos(c.comisionCentavos)}</dd>
      <Renglones
        filas={[
          ['IVA de la comisión', c.ivaCentavos],
          ['Reembolsos a clientes', c.cargosCentavos],
          ['ISR retenido (ventas con tarjeta)', c.retencionIsrCentavos],
          ['IVA retenido (ventas con tarjeta)', c.retencionIvaCentavos],
        ]}
      />
      <dt>Descuentos por reclamos</dt>
      <dd>{formatoPesos(c.descuentosCentavos)}</dd>
      <Renglones
        filas={[
          ['Saldo a favor del corte anterior', c.saldoAnteriorCentavos],
          ['Pedidos sin repartidor que cubre Pedimo', c.compensacionesCentavos],
          ['Productos pagados con tarjeta (los cobró Pedimo)', c.comidaTarjetaCentavos],
        ]}
      />
    </>
  )
}

/** Qué pedidos suman los reembolsos a clientes de un corte. */
export function NotaReembolsos({ cargos = [] }) {
  if (cargos.length === 0) return null
  return <p className="nota">Reembolsos a clientes: {cargos.map((x) => `pedido ${x.pedidoId}, ${formatoPesos(x.montoCentavos)}`).join('; ')}.</p>
}
