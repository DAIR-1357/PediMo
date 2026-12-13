// Sesión del repartidor, del restaurante, del solicitante o del cliente guardada en el teléfono: { id, token }. La del administrador está en admin/sesion.js.
// Con token null, la sesión venció: se conserva de quién es, para seguir mostrando sus pedidos y pedir solo la contraseña.
// rol: 'repartidor' | 'restaurante' | 'solicitante' | 'cliente'. La del solicitante se borra al vencer: entra de nuevo.

const llaveSesion = (rol) => `pedimo.${rol}Sesion`
const LLAVE_TELEFONO = 'pedimo.telefono'

/** Se emite en window al volver a entrar, para repetir las consultas que fallaron. */
export const EVENTO_ENTRAR = 'pedimo:entrar'

/** Devuelve el número como entero, o null si no es un entero positivo. */
export function validarId(valor) {
  const texto = String(valor ?? '').trim()
  return /^[1-9]\d{0,9}$/.test(texto) ? Number(texto) : null
}

/** Devuelve { id, token } o null si nadie ha entrado o se cerró la sesión. */
export function leerSesion(rol, almacenamiento = globalThis.localStorage) {
  try {
    const { id, token } = JSON.parse(almacenamiento.getItem(llaveSesion(rol)))
    return validarId(id) !== null && (token === null || typeof token === 'string') ? { id, token } : null
  } catch {
    return null
  }
}

export function guardarSesion(rol, { id, token }, almacenamiento = globalThis.localStorage) {
  almacenamiento.setItem(llaveSesion(rol), JSON.stringify({ id, token }))
}

/** El servidor rechazó este token. Si ya se guardó otro, no lo toca: el rechazo llegó tarde. */
export function vencerSesion(rol, token, almacenamiento = globalThis.localStorage) {
  const actual = leerSesion(rol, almacenamiento)
  if (actual?.token === token) guardarSesion(rol, { id: actual.id, token: null }, almacenamiento)
}

/** No borra el último teléfono. Los datos de Dexie los limpia almacen.limpiarAlSalir. */
export function borrarSesion(rol, almacenamiento = globalThis.localStorage) {
  almacenamiento.removeItem(llaveSesion(rol))
}

/** Último teléfono que entró en este equipo, para no volver a escribirlo. El del administrador no se guarda. */
export function leerUltimoTelefono(almacenamiento = globalThis.localStorage) {
  return almacenamiento.getItem(LLAVE_TELEFONO) ?? ''
}

export function guardarUltimoTelefono(telefono, almacenamiento = globalThis.localStorage) {
  almacenamiento.setItem(LLAVE_TELEFONO, telefono)
}
