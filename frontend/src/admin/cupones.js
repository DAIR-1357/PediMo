// Cupones que paga Pedimo: lo que se escribe en el formulario y cómo se muestra. Funciones puras.

import { formatoPesos } from '../formato.js'
import { pesosACentavos } from './montos.js'

const ESTADOS = { VIGENTE: 'Vigente', PROGRAMADO: 'Programado', PAUSADO: 'Pausado', AGOTADO: 'Agotado', TERMINADO: 'Terminado' }
export const textoEstadoCupon = (estado) => ESTADOS[estado] ?? estado
/** Tono de componentes/Estado.jsx. */
export const tonoCupon = (estado) => ({ VIGENTE: 'ACTIVO', PAUSADO: 'SUSPENDIDO', AGOTADO: 'BAJA', TERMINADO: 'BAJA' })[estado]

export const textoDescuento = ({ tipo, montoCentavos }) => (tipo === 'MONTO' ? `${formatoPesos(montoCentavos)} de descuento` : 'Envío gratis')

function usos(texto, mensaje) {
  const limpio = texto.trim()
  if (!/^[1-9]\d{0,4}$/.test(limpio)) throw new Error(mensaje)
  return Number(limpio)
}

/** Lo que se puede cambiar después: el resto del cupón ya se repartió. */
export function prepararLimites(v) {
  if (v.fin === '') throw new Error('Elige cuándo termina')
  const limites = {
    fin: v.fin,
    minimoCentavos: v.minimo.trim() === '' ? 0 : pesosACentavos(v.minimo, 'el mínimo en productos'),
    usosTotales: usos(v.usosTotales, 'Escribe cuántas veces se puede usar en total, por ejemplo 50'),
    usosPorCliente: usos(v.usosPorCliente, 'Escribe cuántas veces lo puede usar cada cliente, por ejemplo 1'),
  }
  if (limites.usosPorCliente > limites.usosTotales) throw new Error('Los usos por cliente no pueden ser más que los usos en total')
  return limites
}

/** @param v { codigo, tipo, monto?, inicio, fin, minimo, usosTotales, usosPorCliente } como se escribieron */
export function prepararCupon(v) {
  const codigo = v.codigo.trim().toUpperCase()
  if (!/^[A-Z0-9]{4,20}$/.test(codigo)) throw new Error('Escribe un código de 4 a 20 letras y números, sin espacios ni acentos')
  if (v.inicio === '') throw new Error('Elige cuándo empieza')
  const limites = prepararLimites(v)
  if (v.fin < v.inicio) throw new Error('El cupón no puede terminar antes de empezar')
  return { codigo, tipo: v.tipo, ...(v.tipo === 'MONTO' && { montoCentavos: pesosACentavos(v.monto, 'el descuento') }), inicio: v.inicio, ...limites }
}
