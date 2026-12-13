// Qué ve el cliente de su pedido: texto de la etapa y en qué paso va. Función pura (sin React) para probarla en Node.

import { formatoHora } from './formato.js'

/** Pasos de la barra, en orden. */
export const PASOS = ['Aceptado', 'En preparación', 'En camino', 'Entregado']

const TERMINADOS = {
  ENTREGADO: 'Entregado',
  CANCELADO: 'Cancelado',
  RECHAZADO: 'El negocio no pudo aceptar tu pedido',
  DEVUELTO: 'No se entregó',
}

/**
 * @param pedido { estado, aceptadoEn?, listoEstimado?, porLlegar?, motivo? } como lo da el servidor
 * @param ahora Date
 * @returns {{ texto: string, paso: number|null, detalle: string|null }} paso: índice en PASOS, o null si no aplica
 */
export function etapaCliente(pedido, ahora = new Date()) {
  const { estado, aceptadoEn = null, listoEstimado = null, porLlegar = null, motivo = null } = pedido
  if (estado === 'PAGO_PENDIENTE') return { texto: 'Esperando tu pago', paso: null, detalle: null }
  if (estado === 'POR_CONFIRMAR') return { texto: 'Esperando que el negocio acepte', paso: null, detalle: null }
  if (estado === 'RECOGIDO') return { texto: porLlegar ? 'Ya casi llega' : 'En camino', paso: 2, detalle: null }
  if (estado === 'ENTREGADO') return { texto: TERMINADOS.ENTREGADO, paso: 3, detalle: null }
  if (estado in TERMINADOS) return { texto: TERMINADOS[estado], paso: null, detalle: motivo }

  // PENDIENTE o ASIGNADO: el negocio la prepara mientras no llegue la hora que dio.
  const preparando = aceptadoEn !== null && listoEstimado !== null && ahora < new Date(listoEstimado)
  const reparto = estado === 'ASIGNADO' ? 'El repartidor va por tu pedido' : 'Buscando repartidor'
  if (preparando) return { texto: `En preparación · listo ~${formatoHora(listoEstimado)}`, paso: 1, detalle: reparto }
  return { texto: reparto, paso: aceptadoEn !== null ? 1 : 0, detalle: null }
}

/** "Ubicación de hace X min" cuando el punto del repartidor tiene más de un minuto; null si es reciente. */
export function textoAntiguedad(actualizadaEn, ahora = new Date()) {
  const minutos = Math.floor((ahora - new Date(actualizadaEn)) / 60_000)
  return minutos < 1 ? null : `Ubicación de hace ${minutos} min`
}
