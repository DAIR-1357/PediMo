// Causas por las que no se entregó un pedido con tarjeta ya recogido (backend/src/calculos/cancelacion.js).

import { formatoPesos } from '../formato.js'

const CAUSAS = {
  CLIENTE: 'El cliente no apareció o no lo recibió',
  REPARTIDOR: 'Falla del repartidor',
  SIN_RESPONSABLE: 'Accidente o causa sin aclarar',
}

export const textoCausa = (causa) => CAUSAS[causa] ?? causa

/** Qué pasa con el dinero con una de las opciones que manda el servidor. Los montos son suyos. */
export function consecuencias(o) {
  return [
    o.devolucionClienteCentavos > 0 ? `Se le devuelven ${formatoPesos(o.devolucionClienteCentavos)} al cliente.` : 'No se le devuelve el pago al cliente.',
    `El negocio cobra ${formatoPesos(o.pagoNegocioCentavos)} en su corte.`,
    o.pagoRepartidorCentavos > 0 ? `El repartidor cobra ${formatoPesos(o.pagoRepartidorCentavos)} de envío y propina.` : 'El repartidor no cobra el envío.',
    ...(o.descuentoRepartidorCentavos > 0 ? [`Se le descuentan ${formatoPesos(o.descuentoRepartidorCentavos)} al repartidor.`] : []),
    ...(o.perdidaPedimoCentavos > 0 ? [`Pedimo absorbe ${formatoPesos(o.perdidaPedimoCentavos)}.`] : []),
  ]
}
