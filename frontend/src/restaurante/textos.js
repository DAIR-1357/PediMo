// Textos y fechas de las pantallas del restaurante.

const ESTADOS = {
  PENDIENTE: 'Sin repartidor',
  ASIGNADO: 'Con repartidor',
  RECOGIDO: 'En camino',
  ENTREGADO: 'Entregado',
  CANCELADO: 'Cancelado',
  DEVUELTO: 'Devuelto',
}
const ESTADOS_RECLAMO = { ABIERTO: 'En revisión', APROBADO: 'Aprobado', RECHAZADO: 'Rechazado' }
const ESTADOS_MENSAJE = { PENDIENTE: 'Enviando', ENVIADO: 'Enviado', ENTREGADO: 'Entregado', FALLIDO: 'No llegó' }

export const textoEstadoPedido = (estado) => ESTADOS[estado] ?? estado
export const textoEstadoReclamo = (estado) => ESTADOS_RECLAMO[estado] ?? estado
export const textoMensaje = (estado) => ESTADOS_MENSAJE[estado] ?? estado
export const contarPedidos = (n) => (n === 1 ? '1 pedido' : `${n} pedidos`)

// Los días llegan como AAAA-MM-DD, sin hora: se leen y se muestran en UTC para que no se recorran.
const DIA = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })

export function formatoDia(dia) {
  return DIA.format(new Date(`${dia}T00:00:00Z`))
}

/** Lunes de la semana (lunes a domingo) de un día AAAA-MM-DD. */
export function lunesDe(dia) {
  const fecha = new Date(`${dia}T00:00:00Z`)
  fecha.setUTCDate(fecha.getUTCDate() - ((fecha.getUTCDay() + 6) % 7))
  return fecha.toISOString().slice(0, 10)
}
