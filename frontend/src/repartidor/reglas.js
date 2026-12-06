// Reglas puras de la cola del repartidor: sin red, sin base de datos y sin fecha actual.
// El servidor siempre decide; aquí solo se evita encolar cambios que sin duda rechazaría.

const TRANSICIONES = {
  ASIGNADO: ['RECOGIDO', 'CANCELADO'],
  RECOGIDO: ['ENTREGADO', 'CANCELADO'],
}
const MAX_MOTIVO = 500
const RESULTADOS = ['APLICADO', 'RECHAZADO', 'ERROR']

export class ErrorCambio extends Error {
  constructor(mensaje) {
    super(mensaje)
    this.name = 'ErrorCambio'
  }
}

/** Devuelve el motivo sin espacios sobrantes, o lanza ErrorCambio si está vacío o es muy largo. */
export function validarMotivo(motivo, mensajeVacio) {
  const texto = String(motivo ?? '').trim()
  if (!texto) throw new ErrorCambio(mensajeVacio)
  if (texto.length > MAX_MOTIVO) throw new ErrorCambio(`El motivo admite máximo ${MAX_MOTIVO} caracteres`)
  return texto
}

/** Estado que ve el repartidor: el del servidor más sus cambios por enviar, en orden. */
export function estadoEfectivo(pedido, cola) {
  return cola
    .filter((c) => c.pedidoId === pedido.id && c.estado === 'PENDIENTE')
    .reduce((_, c) => c.a, pedido.estado)
}

/**
 * Valida un cambio contra lo guardado en el teléfono y devuelve los campos que se encolan.
 * @throws {ErrorCambio} con un mensaje para mostrar al repartidor
 */
export function prepararCambio(pedido, cola, { a, motivo, claveEntrega }) {
  if (!pedido) throw new ErrorCambio('El pedido no está en este teléfono')
  const actual = estadoEfectivo(pedido, cola)
  if (!TRANSICIONES[actual]?.includes(a)) throw new ErrorCambio(`No se puede pasar de ${actual} a ${a}`)

  if (a === 'CANCELADO') {
    return { pedidoId: pedido.id, a, motivo: validarMotivo(motivo, 'La cancelación requiere motivo') }
  }
  if (a === 'ENTREGADO') {
    if (pedido.claveBloqueada) throw new ErrorCambio('Clave bloqueada: avisa a la plataforma')
    const clave = String(claveEntrega ?? '').trim()
    if (!clave) throw new ErrorCambio('Falta la clave de entrega')
    return { pedidoId: pedido.id, a, claveEntrega: clave }
  }
  return { pedidoId: pedido.id, a }
}

/** Qué puede hacer el repartidor con el pedido, según el estado que ve. */
export function accionesPermitidas(pedido) {
  const siguientes = TRANSICIONES[pedido.estado] ?? []
  return {
    recoger: siguientes.includes('RECOGIDO'),
    entregar: siguientes.includes('ENTREGADO') && !pedido.claveBloqueada,
    cancelar: siguientes.includes('CANCELADO'),
    avisarPlataforma: siguientes.length > 0 && pedido.claveBloqueada === true,
  }
}

/**
 * Lo que el repartidor paga al recoger. Con pago anticipado, el restaurante ya cobró la comida.
 * Un pedido guardado en el teléfono sin el campo se trata como no pagado.
 */
export function pagoAlRestaurante(pedido) {
  return pedido.pagadoAnticipado === true ? 0 : pedido.montoComidaCentavos
}

/** Formato que espera POST /api/repartidor/sincronizar. Único lugar por donde sale la clave. */
export function aCambioApi({ idCambio, pedidoId, a, motivo, claveEntrega, horaTelefono }) {
  return { idCambio, pedidoId, a, motivo, claveEntrega, horaTelefono }
}

/** Une cada cambio enviado con su resultado. Los que no traen resultado reconocible siguen pendientes. */
export function emparejarResultados(lote, resultados) {
  const porId = new Map(resultados.filter((r) => RESULTADOS.includes(r?.resultado)).map((r) => [r.idCambio, r]))
  return lote.filter((c) => porId.has(c.idCambio)).map((cambio) => ({ cambio, respuesta: porId.get(cambio.idCambio) }))
}

/** Copia del cambio sin la clave de entrega. */
export function sinClave(cambio) {
  const copia = { ...cambio }
  delete copia.claveEntrega
  return copia
}

/** Datos para las pantallas. Nunca incluye claves de entrega. */
export function construirVista({ pedidos, cola, rechazos, ultimaSincronizacion }) {
  return {
    pedidos: pedidos.map((p) => ({
      ...p,
      estado: estadoEfectivo(p, cola),
      porEnviar: cola.some((c) => c.pedidoId === p.id && c.estado === 'PENDIENTE'),
    })),
    cola: cola.map(sinClave),
    rechazos,
    ultimaSincronizacion,
  }
}

/** Espera antes del siguiente intento: 2, 4, 8… segundos, máximo 60. */
export function esperaReintentoMs(fallosSeguidos) {
  return Math.min(60_000, 1000 * 2 ** fallosSeguidos)
}
