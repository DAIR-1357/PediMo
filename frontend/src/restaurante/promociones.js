// Promociones del negocio: lo que se escribe en el formulario y cómo se muestra. Funciones puras.

import { formatoDia } from './textos.js'

const ESTADOS = { VIGENTE: 'Vigente', PROGRAMADA: 'Programada', PAUSADA: 'Pausada', TERMINADA: 'Terminada' }
export const textoEstadoPromocion = (estado) => ESTADOS[estado] ?? estado
/** Tono de componentes/Estado.jsx. */
export const tonoPromocion = (estado) => ({ VIGENTE: 'ACTIVO', PAUSADA: 'SUSPENDIDO', TERMINADA: 'BAJA' })[estado]

export const textoFechas = ({ inicio, fin }) =>
  inicio === fin ? `Solo el ${formatoDia(inicio)}` : `Del ${formatoDia(inicio)} al ${formatoDia(fin)}`

/** Lo que ve el cliente en la tarjeta del negocio, o null. */
export function textoAnuncio(promocion) {
  if (!promocion) return null
  return promocion.todoElMenu ? `${promocion.porcentaje}% de descuento` : `Hasta ${promocion.porcentaje}% de descuento`
}

/**
 * @param v { nombre, porcentaje, inicio, fin, alcance: 'TODO' | 'ALGUNOS' } como se escribieron
 * @param productoIds los marcados
 */
export function prepararPromocion(v, productoIds) {
  const nombre = v.nombre.trim()
  if (nombre === '') throw new Error('Escribe el nombre de la promoción')
  if (!/^\d{1,2}$/.test(v.porcentaje.trim())) throw new Error('Escribe el descuento sin decimales, por ejemplo 20')
  if (v.inicio === '' || v.fin === '') throw new Error('Elige cuándo empieza y cuándo termina')
  if (v.fin < v.inicio) throw new Error('La promoción no puede terminar antes de empezar')
  const todoElMenu = v.alcance === 'TODO'
  if (!todoElMenu && productoIds.length === 0) throw new Error('Elige al menos un producto')
  return { nombre, porcentaje: Number(v.porcentaje), inicio: v.inicio, fin: v.fin, todoElMenu, productoIds: todoElMenu ? [] : productoIds }
}
