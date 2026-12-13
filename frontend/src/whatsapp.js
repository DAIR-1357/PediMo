/** Abre el chat con ese número y el mensaje ya escrito. telefono: 10 dígitos, de México. */
export const abrirChat = (telefono, mensaje) => `https://wa.me/52${telefono}?text=${encodeURIComponent(mensaje)}`
