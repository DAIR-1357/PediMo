// Reglas puras de la cola del repartidor: sin red, sin base de datos y sin fecha actual.
// El servidor siempre decide; aquí solo se evita encolar cambios que sin duda rechazaría.

import { formatoPesos } from '../formato.js'

const TRANSICIONES = {
  ASIGNADO: ['RECOGIDO', 'PENDIENTE', 'CANCELADO'], // PENDIENTE: lo suelta y regresa a la lista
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
export function prepararCambio(pedido, cola, { a, motivo, causa, claveEntrega, edadConfirmada }) {
  if (!pedido) throw new ErrorCambio('El pedido no está en este teléfono')
  const actual = estadoEfectivo(pedido, cola)
  if (!TRANSICIONES[actual]?.includes(a)) throw new ErrorCambio(`No se puede pasar de ${actual} a ${a}`)

  if (a === 'CANCELADO') {
    const cancelacion = { pedidoId: pedido.id, a, motivo: validarMotivo(motivo, 'La cancelación requiere motivo') }
    if (causa === undefined) return cancelacion
    const conEstado = { ...pedido, estado: actual }
    if (causa === CAUSA_AUSENTE) {
      if (!puedeEsperar(conEstado) || !pedido.esperaHasta) throw new ErrorCambio('Primero avisa que el cliente no sale')
    } else if (causa === CAUSA_MENOR) {
      if (!puedeMarcarMenor(conEstado)) throw new ErrorCambio('Solo se marca en un pedido con alcohol ya recogido')
    } else if (!puedeMarcarImpago(conEstado)) throw new ErrorCambio('Solo se marca que no pagó en un pedido en efectivo ya recogido')
    return { ...cancelacion, causa }
  }
  if (a === 'PENDIENTE') return { pedidoId: pedido.id, a, motivo: validarMotivo(motivo, 'Escribe por qué no puedes llevarlo') }
  if (a === 'ENTREGADO') {
    if (pedido.claveBloqueada) throw new ErrorCambio('Clave bloqueada: avisa a la plataforma')
    const clave = String(claveEntrega ?? '').trim()
    if (pedido.requiereEdad && edadConfirmada !== true) throw new ErrorCambio('Revisa su identificación y confirma que es mayor de edad')
    if (!clave) throw new ErrorCambio('Falta la clave de entrega')
    return { pedidoId: pedido.id, a, claveEntrega: clave, ...(pedido.requiereEdad ? { edadConfirmada: true } : {}) }
  }
  return { pedidoId: pedido.id, a }
}

/** De qué se compone su ganancia, además del envío. null si es solo el envío. */
export function notaGanancia({ propinaCentavos: propina = 0, cargoPrioridadCentavos: prioridad = 0 }) {
  const partes = [propina > 0 && `${formatoPesos(propina)} de propina`, prioridad > 0 && `${formatoPesos(prioridad)} por ser prioritario`].filter(Boolean)
  return partes.length > 0 ? `Tu ganancia incluye ${partes.join(' y ')}.` : null
}

/** Lo que pone Pedimo por el cliente: su cupón y su saldo. Con tarjeta el repartidor no cobra, así que no le afecta. */
export function notaCobroMenor({ descuentoCuponCentavos: cupon = 0, saldoUsadoCentavos: saldo = 0, metodoPago }) {
  if (cupon + saldo === 0 || metodoPago === 'TARJETA') return null
  const usado = [cupon > 0 && 'un cupón', saldo > 0 && 'su saldo'].filter(Boolean).join(' y ')
  return `El cliente usó ${usado} y te paga ${formatoPesos(cupon + saldo)} menos. Pedimo te los abona en tu cuenta.`
}

/** El cliente no pagó: solo si el repartidor iba a cobrarle, con el pedido ya recogido. */
export const CAUSA_IMPAGO = 'IMPAGO'
export const puedeMarcarImpago = (pedido) => pedido.estado === 'RECOGIDO' && pedido.metodoPago !== 'TARJETA'

/** El cliente no salió y ya se le esperó. El plazo lo lleva el servidor. */
export const CAUSA_AUSENTE = 'AUSENTE'
export const puedeEsperar = (pedido) => pedido.estado === 'RECOGIDO'

/** Lleva alcohol y quien lo recibe es menor de edad o no se identificó. El cliente no queda bloqueado. */
export const CAUSA_MENOR = 'MENOR'
export const puedeMarcarMenor = (pedido) => pedido.estado === 'RECOGIDO' && pedido.requiereEdad === true

/** Qué puede hacer el repartidor con el pedido, según el estado que ve. */
export function accionesPermitidas(pedido) {
  const siguientes = TRANSICIONES[pedido.estado] ?? []
  return {
    recoger: siguientes.includes('RECOGIDO'),
    entregar: siguientes.includes('ENTREGADO') && !pedido.claveBloqueada,
    soltar: siguientes.includes('PENDIENTE'),
    cancelar: siguientes.includes('CANCELADO'),
    avisarPlataforma: siguientes.length > 0 && pedido.claveBloqueada === true,
  }
}

/**
 * Lo que el repartidor paga al recoger. Con pago anticipado, el restaurante ya cobró la comida; con tarjeta, se la paga Pedimo.
 * Un pedido guardado en el teléfono sin el campo se trata como no pagado.
 */
export function pagoAlRestaurante(pedido) {
  return pedido.pagadoAnticipado === true || pedido.metodoPago === 'TARJETA' ? 0 : pedido.montoComidaCentavos
}

/** Envío más propina. Un pedido guardado en el teléfono sin el campo es anterior a la propina. */
export const gananciaPedido = (pedido) => pedido.gananciaRepartidorCentavos ?? pedido.pagoRepartidorCentavos

/** Aviso sobre lo que ya está pagado, o null si paga y cobra todo. El monto a cobrar lo da el servidor. */
export function notaPago(pedido) {
  if (pedido.metodoPago === 'TARJETA') return 'Pagado con tarjeta: no pagues al negocio ni cobres al cliente.'
  return pedido.pagadoAnticipado === true ? 'Productos ya pagados: cobra solo el envío.' : null
}

/** Qué pasa si cancela, o null si no hay nada que advertir. El servidor deja por resolver los de tarjeta ya recogidos. */
export function notaCancelar(pedido) {
  if (pedido.estado === 'ASIGNADO') return 'Solo si el negocio está cerrado o no tiene el pedido: nadie más podrá llevarlo. Si tú no puedes ir, usa "No puedo llevarlo".'
  return pedido.metodoPago === 'TARJETA' && pedido.estado === 'RECOGIDO'
    ? 'Ya lo recogiste. Pedimo revisará qué pasó: si el cliente no lo recibió, te pagamos tu envío. Si fue por una falla tuya, se te descuentan los productos.'
    : null
}

/** Formato que espera POST /api/repartidor/sincronizar. Único lugar por donde sale la clave. */
export function aCambioApi({ idCambio, pedidoId, a, motivo, causa, claveEntrega, edadConfirmada, horaTelefono }) {
  return { idCambio, pedidoId, a, motivo, causa, claveEntrega, ...(edadConfirmada ? { edadConfirmada } : {}), horaTelefono }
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
