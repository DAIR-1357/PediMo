// PROVISIONAL, SOLO DESARROLLO — REEMPLAZAR ANTES DEL PILOTO por PIN o token por repartidor.
// Cualquiera puede escribir el id de otro repartidor. El servidor solo acepta este encabezado
// con PEDIMO_ID_POR_ENCABEZADO=true y fuera de producción.

const LLAVE = 'pedimo.repartidorId'

/** Devuelve el id como entero, o null si no es un entero positivo. */
export function validarRepartidorId(valor) {
  const texto = String(valor ?? '').trim()
  return /^[1-9]\d{0,9}$/.test(texto) ? Number(texto) : null
}

export function leerRepartidorId(almacenamiento = globalThis.localStorage) {
  return validarRepartidorId(almacenamiento.getItem(LLAVE))
}

export function guardarRepartidorId(valor, almacenamiento = globalThis.localStorage) {
  const id = validarRepartidorId(valor)
  if (id === null) throw new TypeError('El id del repartidor debe ser un entero positivo')
  almacenamiento.setItem(LLAVE, String(id))
  return id
}

export function encabezadosIdentidad(repartidorId) {
  return { 'X-Repartidor-Id': String(repartidorId) }
}
