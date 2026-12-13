// Qué pedido se está pagando, para que la página de pago de prueba sepa a cuál regresar (PagoSimulado.jsx).

const LLAVE = 'pedimo.pago'

export function guardarPago({ pedidoId, url }, almacenamiento = globalThis.sessionStorage) {
  almacenamiento.setItem(LLAVE, JSON.stringify({ pedidoId, url }))
}

/** Sale a la página de pago. "Atrás" regresa a la pantalla donde estaba. */
export function irAPagar(pedidoId, url) {
  guardarPago({ pedidoId, url })
  window.location.href = url
}

/** @returns { pedidoId, url } o null */
export function leerPago(almacenamiento = globalThis.sessionStorage) {
  try {
    const { pedidoId, url } = JSON.parse(almacenamiento.getItem(LLAVE))
    return Number.isInteger(pedidoId) && /^https?:\/\//.test(url) ? { pedidoId, url } : null
  } catch {
    return null
  }
}
