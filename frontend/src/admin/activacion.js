// Mensajes que el administrador envía por WhatsApp: enlace de acceso y aviso de rechazo. Funciones puras.

/** Abre el chat con ese número y el mensaje ya escrito. telefono: 10 dígitos, de México. */
const abrirChat = (telefono, mensaje) => `https://wa.me/52${telefono}?text=${encodeURIComponent(mensaje)}`

/** El token va después de #: el navegador no lo manda al servidor, así que no queda en sus registros. */
export const enlaceActivacion = (token, { origin, pathname }) => `${origin}${pathname}#/activar/${token}`

export function enlaceWhatsApp({ nombre, telefono, token }, ubicacion) {
  const mensaje =
    `Hola, ${nombre}. Entra a este enlace para crear tu contraseña de Pedimo: ${enlaceActivacion(token, ubicacion)}\n\n` +
    'Sirve una sola vez y vence en 48 horas. No lo compartas con nadie.'
  return abrirChat(telefono, mensaje)
}

/** Aviso de solicitud rechazada, con el motivo y el enlace para enviar otra. */
export function enlaceRechazo({ nombre, telefono, motivo }, { origin, pathname }) {
  const mensaje =
    `Hola, ${nombre}. Revisamos tu solicitud para unirte a Pedimo y por ahora no podemos aprobarla.\n\n` +
    `Motivo: ${motivo.trim()}\n\n` +
    `Si puedes corregirlo, envía otra solicitud aquí: ${origin}${pathname}#/solicitud`
  return abrirChat(telefono, mensaje)
}
