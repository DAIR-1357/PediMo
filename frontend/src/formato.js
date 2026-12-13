// Textos para mostrar. Los montos llegan en centavos enteros y no pasan por decimales.

export function formatoPesos(centavos) {
  if (!Number.isSafeInteger(centavos)) throw new TypeError('El monto debe ser un entero en centavos')
  const digitos = String(Math.abs(centavos)).padStart(3, '0')
  const pesos = digitos.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ',')
  return `${centavos < 0 ? '-' : ''}$${pesos}.${digitos.slice(-2)}`
}

const FECHA_HORA = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

/** Fecha y hora del teléfono a partir de una fecha ISO. */
export function formatoFechaHora(iso) {
  return FECHA_HORA.format(new Date(iso))
}

const HORA = new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit', hour12: true })

/** Hora del teléfono a partir de una fecha ISO. */
export function formatoHora(iso) {
  return HORA.format(new Date(iso))
}

const FECHA = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** '2027-03-01' → '1 de marzo de 2027' */
export function formatoFecha(dia) {
  return FECHA.format(new Date(`${dia}T00:00:00Z`))
}

const ESTADOS = { PENDIENTE: 'Disponible', ASIGNADO: 'Asignado', RECOGIDO: 'Recogido', ENTREGADO: 'Entregado', CANCELADO: 'Cancelado' }

export function textoEstado(estado) {
  return ESTADOS[estado] ?? estado
}
