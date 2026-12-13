// Propina del pedido, en centavos. Es completa para el repartidor y nunca viene premarcada.

import { pesosACentavos } from '../admin/montos.js'
import { formatoPesos } from '../formato.js'

export const PROPINAS = [0, 1000, 2000]
export const OTRA = 'OTRA'
export const SIN_PROPINA = Object.freeze({ opcion: 0, texto: '' })

/**
 * @param propina { opcion: una de PROPINAS u OTRA, texto: lo escrito en "Otra cantidad" }
 * @returns {{ centavos: number } | { error: string }}
 */
export function leerPropina({ opcion, texto }, maximoCentavos) {
  if (opcion !== OTRA) return { centavos: opcion }
  let centavos
  try {
    centavos = pesosACentavos(texto, 'la propina')
  } catch (e) {
    return { error: e.message }
  }
  return centavos > maximoCentavos ? { error: `La propina puede ser de hasta ${formatoPesos(maximoCentavos)}` } : { centavos }
}
