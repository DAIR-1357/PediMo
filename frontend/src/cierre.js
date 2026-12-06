// Textos del cierre del día. Los montos los calcula el servidor; aquí solo se decide cómo mostrarlos.

import { formatoPesos } from './formato.js'

/** Día del teléfono como AAAA-MM-DD (no el de UTC, que cambia a las 6 p. m.). */
export function diaLocal(fecha) {
  const dos = (n) => String(n).padStart(2, '0')
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`
}

/** Si el efectivo sale negativo, es la plataforma la que debe: nunca se muestra un efectivo negativo. */
export function lineaEfectivo(centavos) {
  return centavos < 0
    ? { etiqueta: 'La plataforma te debe', monto: formatoPesos(-centavos) }
    : { etiqueta: 'Efectivo a entregar', monto: formatoPesos(centavos) }
}

/** Aviso de los cambios que el servidor todavía no aplica, o null si no hay. */
export function avisoNoIncluidos(cola) {
  const porEnviar = cola.filter((c) => c.estado === 'PENDIENTE').length
  const conError = cola.filter((c) => c.estado === 'ERROR').length
  if (porEnviar + conError === 0) return null
  const cambios = (n) => (n === 1 ? '1 cambio' : `${n} cambios`)
  const partes = []
  if (porEnviar > 0) partes.push(`${cambios(porEnviar)} por enviar`)
  if (conError > 0) partes.push(`${cambios(conError)} con error`)
  return `Este cierre no incluye ${partes.join(' ni ')}.`
}
