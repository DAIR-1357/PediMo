// Sesión del administrador. El token vive solo en sessionStorage: se borra al salir, con un 401 o al cerrar la pestaña.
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
