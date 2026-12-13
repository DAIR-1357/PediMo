// Comprobante con que el repartidor paga lo que debe a Pedimo. Funciones puras.

import { pesosACentavos } from '../admin/montos.js'

export const METODOS = [['TRANSFERENCIA', 'Transferencia'], ['DEPOSITO', 'Depósito en Oxxo u otra tienda o banco']]
const TEXTOS_METODO = { EN_PERSONA: 'En persona', TRANSFERENCIA: 'Transferencia', DEPOSITO: 'Depósito', FICHA: 'Ficha en tienda' }
export const textoMetodo = (metodo) => TEXTOS_METODO[metodo] ?? metodo

const ESTADOS = { PENDIENTE: 'En revisión', APROBADO: 'Recibido', RECHAZADO: 'Rechazado' }
export const textoEstadoDeposito = (estado) => ESTADOS[estado] ?? estado

/** @throws {Error} con el primer dato que falta, en español */
export function prepararDeposito({ metodo, monto, folio }, foto, idRegistro) {
  if (!METODOS.some(([valor]) => valor === metodo)) throw new Error('Elige cómo pagaste')
  const montoCentavos = pesosACentavos(monto, 'cuánto pagaste')
  if (montoCentavos === 0) throw new Error('Escribe cuánto pagaste')
  if (folio.trim().length < 4) throw new Error('Escribe el folio completo, como sale en el comprobante')
  if (!foto) throw new Error('Agrega la foto del comprobante')
  return { idRegistro, metodo, montoCentavos, folio: folio.trim(), foto }
}

/** De 4 en 4, para copiarla o dictarla. */
export const enGrupos = (numero) => numero.replace(/(\d{4})(?=\d)/g, '$1 ')
