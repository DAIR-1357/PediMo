// Mensajes que el administrador envía por WhatsApp: enlace de acceso, y aviso de solicitud aprobada o rechazada. Funciones puras.

import { abrirChat } from '../whatsapp.js'

/** El token va después de #: el navegador no lo manda al servidor, así que no queda en sus registros. */
export const enlaceActivacion = (token, { origin, pathname }) => `${origin}${pathname}#/activar/${token}`

export function enlaceWhatsApp({ nombre, telefono, token }, ubicacion) {
  const mensaje =
    `Hola, ${nombre}. Entra a este enlace para elegir cómo entrar a tu cuenta de Pedimo: ${enlaceActivacion(token, ubicacion)}\n\n` +
    'Sirve una sola vez y vence en 48 horas. No lo compartas con nadie.'
  return abrirChat(telefono, mensaje)
}

/** Aviso de solicitud aprobada. No lleva ningún acceso: entra con la cuenta que ya creó. */
export function enlaceAprobada({ nombre, telefono }, { origin, pathname }) {
  const mensaje =
    `Hola, ${nombre}. Tu solicitud para unirte a Pedimo se aprobó.\n\n` +
    `Entra igual que cuando creaste tu cuenta, con Google o con tu correo: ${origin}${pathname}`
  return abrirChat(telefono, mensaje)
}

/** Aviso de solicitud rechazada, con el motivo y el enlace para corregirla. Sin cuenta, desde ahí mismo puede crearla. */
export function enlaceRechazo({ nombre, telefono, motivo }, { origin, pathname }) {
  const mensaje =
    `Hola, ${nombre}. Revisamos tu solicitud para unirte a Pedimo y por ahora no podemos aprobarla.\n\n` +
    `Motivo: ${motivo.trim()}\n\n` +
    `Si puedes corregirlo, entra a tu cuenta y envíala otra vez: ${origin}${pathname}#/solicitud`
  return abrirChat(telefono, mensaje)
}
