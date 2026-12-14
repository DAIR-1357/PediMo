// Textos, contacto y datos de los reportes a soporte. Funciones puras.

import { formatoPesos } from './formato.js'
import { abrirChat } from './whatsapp.js'

export const CATEGORIAS = [
  ['PEDIDO', 'Problema con un pedido'],
  ['COBRO', 'Cobro, pago o corte'],
  ['ACCIDENTE', 'Accidente o seguridad'],
  ['CUENTA', 'Mi cuenta o mis datos'],
  ['APP', 'La app falla'],
  ['OTRO', 'Otro'],
]

/** Las del cliente de la app, que siempre reporta desde un pedido. */
export const CATEGORIAS_CLIENTE = [
  ['FALTA_PRODUCTO', 'Faltó algo'],
  ['LLEGO_MAL', 'Llegó mal o equivocado'],
  ['NO_LLEGO', 'No llegó'],
  ['COBRO', 'Problema con el cobro'],
  ['OTRO', 'Otro'],
]
export const MAX_FOTOS_REPORTE = 3 // el mismo límite del servidor

/** No se elige en el formulario: la pone el botón de emergencia. */
const EMERGENCIA = ['EMERGENCIA', 'Emergencia']

export const textoCategoria = (categoria, categorias = [...CATEGORIAS, ...CATEGORIAS_CLIENTE]) =>
  [...categorias, EMERGENCIA].find(([valor]) => valor === categoria)?.[1] ?? categoria

const ESTADOS = { ABIERTO: 'En revisión', RESUELTO: 'Resuelto' }
export const textoEstadoReporte = (estado) => ESTADOS[estado] ?? estado

/** A dónde se devolvió el dinero de un reporte. @param deAdmin lo lee el administrador, no el cliente */
export function textoReembolso({ montoCentavos, aTarjetaCentavos, aSaldoCentavos, hecho }, deAdmin = false) {
  const [tu, usas] = deAdmin ? ['su', 'usa'] : ['tu', 'usas']
  const partes = [
    aTarjetaCentavos > 0 && `${formatoPesos(aTarjetaCentavos)} a ${tu} tarjeta${hecho ? '' : ' (en proceso)'}`,
    aSaldoCentavos > 0 && `${formatoPesos(aSaldoCentavos)} a ${tu} saldo, que ${usas} en ${tu} siguiente pedido`,
  ].filter(Boolean)
  return `${deAdmin ? 'Se le devolvieron' : 'Te devolvimos'} ${formatoPesos(montoCentavos)}: ${partes.join(' y ')}.`
}

/** @returns { telefono, horario } o null si no hay un teléfono de 10 dígitos. Ver .env.example. */
export function leerContacto(env) {
  const telefono = (env?.VITE_SOPORTE_TELEFONO ?? '').replace(/[\s()-]/g, '')
  if (!/^\d{10}$/.test(telefono)) return null
  return { telefono, horario: env.VITE_SOPORTE_HORARIO?.trim() || null }
}

/** Queda dentro de la app al compilarla: se ve sin señal y aunque el servidor no responda. */
export const CONTACTO = leerContacto(import.meta.env)

/** @param reporte el que se acaba de enviar. Sin la descripción: ya está en el panel. */
export function enlaceSoporte(telefono, reporte) {
  const detalle = reporte ? `Envié el reporte ${reporte.id}: ${textoCategoria(reporte.categoria)}.` : 'Necesito ayuda.'
  return abrirChat(telefono, `Hola, soporte de Pedimo. ${detalle}`)
}

/** Del administrador a quien reportó. */
export const enlaceRespuesta = ({ id, autor }) => abrirChat(autor.telefono, `Hola, ${autor.nombre}. Te escribo de Pedimo por tu reporte ${id}.`)

/** Valores del formulario a lo que espera el servidor. Lanza con el mensaje para la persona. */
export function prepararReporte({ categoria, descripcion, pedido }) {
  if (!categoria) throw new Error('Elige el tipo de problema')
  if (descripcion.trim() === '') throw new Error('Describe el problema')
  const numero = pedido.trim()
  if (numero !== '' && !/^[1-9]\d{0,9}$/.test(numero)) throw new Error('El número de pedido solo lleva dígitos')
  return { categoria, descripcion: descripcion.trim(), pedidoId: numero === '' ? null : Number(numero) }
}
