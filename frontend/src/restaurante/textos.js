// Textos y fechas de las pantallas del restaurante.

const ESTADOS = {
  PAGO_PENDIENTE: 'Esperando pago',
  POR_CONFIRMAR: 'Por aceptar',
  RECHAZADO: 'Rechazado',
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
/** Con lo que el estado solo no dice: si está programado o si el cliente pasa por él. */
export function textoEstadoDe({ estado, apartado = false, tipoEntrega, listoEn }) {
  if (apartado) return 'Programado'
  if (tipoEntrega === 'RECOGER' && estado === 'PENDIENTE') return listoEn ? 'Listo para recoger' : 'En preparación'
  return textoEstadoPedido(estado)
}
export const textoEstadoReclamo = (estado) => ESTADOS_RECLAMO[estado] ?? estado
const METODOS_PAGO = { EFECTIVO: 'Efectivo', TARJETA: 'Tarjeta, pagado en la app' }

/** Cobro con tarjeta de un pedido. null: no se llegó a crear. */
const ESTADOS_PAGO = { PENDIENTE: 'sin pagar', APROBADO: 'pagado', RECHAZADO: 'no pasó', REEMBOLSADO: 'pago devuelto' }
export const textoEstadoPago = (estado) => (estado === null ? 'sin pagar' : ESTADOS_PAGO[estado] ?? estado)

export const textoMetodoPago = (metodo) => METODOS_PAGO[metodo] ?? metodo
export const textoMensaje = (estado) => ESTADOS_MENSAJE[estado] ?? estado
/**
 * Los que esperan respuesta del negocio van antes; los demás conservan su orden.
 * @returns {{ pedidos, programados }} programados: aceptados para más tarde, por hora
 */
export function separarPedidos(lista) {
  return {
    pedidos: lista.filter((p) => !p.apartado).sort((a, b) => Number(b.estado === 'POR_CONFIRMAR') - Number(a.estado === 'POR_CONFIRMAR')),
    programados: lista.filter((p) => p.apartado).sort((a, b) => Date.parse(a.programadoPara) - Date.parse(b.programadoPara)),
  }
}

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
