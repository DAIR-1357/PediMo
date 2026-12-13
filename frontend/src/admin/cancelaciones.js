// Causas por las que no se entregó un pedido con tarjeta ya recogido, o que nadie pasó a recoger al negocio (backend/src/calculos/cancelacion.js).

import { formatoPesos } from '../formato.js'

const CAUSAS = {
  CLIENTE: 'El cliente no apareció o no lo recibió',
  REPARTIDOR: 'Falla del repartidor',
  SIN_RESPONSABLE: 'Accidente o causa sin aclarar',
  DESISTIO: 'El cliente lo canceló ya aceptado y pagó un cargo', // no se elige: la pone el servidor
}

export const textoCausa = (causa) => CAUSAS[causa] ?? causa

/** Qué pasa con el dinero con una de las opciones que manda el servidor. Los montos son suyos. @param recoge no hubo repartidor */
export function consecuencias(o, recoge = false) {
  const reparto = o.pagoRepartidorCentavos > 0 ? `El repartidor cobra ${formatoPesos(o.pagoRepartidorCentavos)} de envío, propina y prioridad.` : 'El repartidor no cobra el envío.'
  return [
    o.devolucionClienteCentavos > 0 ? `Se le devuelven ${formatoPesos(o.devolucionClienteCentavos)} al cliente.` : 'No se le devuelve el pago al cliente.',
    `El negocio cobra ${formatoPesos(o.pagoNegocioCentavos)} en su corte.`,
    ...(recoge ? [] : [reparto]),
    ...(o.descuentoRepartidorCentavos > 0 ? [`Se le descuentan ${formatoPesos(o.descuentoRepartidorCentavos)} al repartidor.`] : []),
    ...(o.perdidaPedimoCentavos > 0 ? [`Pedimo absorbe ${formatoPesos(o.perdidaPedimoCentavos)}.`] : []),
  ]
}
