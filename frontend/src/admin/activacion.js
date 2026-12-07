// Enlace de acceso que el administrador envía por WhatsApp. Funciones puras.

/** El token va después de #: el navegador no lo manda al servidor, así que no queda en sus registros. */
export const enlaceActivacion = (token, { origin, pathname }) => `${origin}${pathname}#/activar/${token}`

/** Abre el chat con ese número y el mensaje ya escrito. telefono: 10 dígitos, de México. */
export function enlaceWhatsApp({ nombre, telefono, token }, ubicacion) {
  const mensaje =
    `Hola, ${nombre}. Entra a este enlace para crear tu contraseña de Pedimo: ${enlaceActivacion(token, ubicacion)}\n\n` +
    'Sirve una sola vez y vence en 48 horas. No lo compartas con nadie.'
  return `https://wa.me/52${telefono}?text=${encodeURIComponent(mensaje)}`
}
