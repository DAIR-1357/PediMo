// TEMPORAL, SOLO DESARROLLO — REEMPLAZAR ANTES DEL PILOTO por inicio de sesión.
// El token vive solo en sessionStorage: se borra al salir, con un 401 o al cerrar la pestaña.
// Nunca va a localStorage ni a la URL.

const LLAVE = 'pedimo.adminToken'

export function leerToken(almacenamiento = globalThis.sessionStorage) {
  return almacenamiento.getItem(LLAVE) || null
}

export function guardarToken(token, almacenamiento = globalThis.sessionStorage) {
  almacenamiento.setItem(LLAVE, token)
}

export function borrarToken(almacenamiento = globalThis.sessionStorage) {
  almacenamiento.removeItem(LLAVE)
}

/** Quita espacios al pegar. Un encabezado HTTP solo admite estos caracteres. */
export function limpiarToken(texto) {
  const token = texto.trim()
  if (token === '') throw new Error('Escribe el token')
  if (!/^[\x21-\x7e]+$/.test(token)) throw new Error('El token tiene espacios o caracteres no válidos')
  return token
}
