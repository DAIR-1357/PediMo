// Datos del pedido nuevo. No calcula montos: eso lo hace el servidor.

const OBLIGATORIOS = [
  ['clienteNombre', 'Escribe el nombre del cliente'],
  ['clienteTelefono', 'Escribe el teléfono del cliente'],
  ['clienteDireccion', 'Escribe la dirección del cliente'],
]

/** 128 bits al azar. crypto.randomUUID no existe en http fuera de localhost (pruebas en la red local). */
export function nuevoIdRegistro() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Función pura.
 * @param campos { dia, distanciaKm, clienteNombre, clienteTelefono, clienteDireccion } como se escribieron
 * @param cantidades { [productoId]: cantidad }
 * @throws {Error} con el primer dato que falta, en español
 */
export function prepararRegistro(campos, cantidades, idRegistro) {
  const productos = Object.entries(cantidades)
    .filter(([, cantidad]) => cantidad > 0)
    .map(([id, cantidad]) => ({ productoId: Number(id), cantidad }))
  if (productos.length === 0) throw new Error('Elige al menos un producto')
  if (!campos.dia) throw new Error('Elige el día')

  const distanciaKm = campos.distanciaKm.trim().replace(',', '.')
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(distanciaKm)) throw new Error('Escribe la distancia en km, por ejemplo 2.5')

  const registro = { idRegistro, dia: campos.dia, distanciaKm, productos }
  for (const [campo, mensaje] of OBLIGATORIOS) {
    registro[campo] = campos[campo].trim()
    if (registro[campo] === '') throw new Error(mensaje)
  }
  // El servidor acepta también +52, espacios y guiones, y guarda solo los 10 dígitos.
  if (registro.clienteTelefono.replace(/\D/g, '').length < 10) throw new Error('El teléfono del cliente debe tener 10 dígitos')
  return registro
}
