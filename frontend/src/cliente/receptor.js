// Quien recibe el pedido si no es quien lo pide. El servidor lo vuelve a revisar.

/** @returns {{ nombre, telefono }} listo para enviar. Lanza un Error con el mensaje para el cliente. */
export function leerReceptor({ nombre, telefono }) {
  if (nombre.trim() === '') throw new Error('Escribe el nombre de quien lo recibe')
  if (telefono.replace(/\D/g, '').length < 10) throw new Error('Escribe los 10 dígitos del teléfono de quien lo recibe')
  return { nombre: nombre.trim(), telefono: telefono.trim() }
}
