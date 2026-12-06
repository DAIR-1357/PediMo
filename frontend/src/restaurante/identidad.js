// TEMPORAL, SOLO DESARROLLO — REEMPLAZAR ANTES DEL PILOTO por PIN o token por restaurante.
// Cualquiera puede escribir el id de otro restaurante. El servidor solo acepta este encabezado
// con PEDIMO_ID_POR_ENCABEZADO=true y fuera de producción.

const LLAVE = 'pedimo.restauranteId'

function validarId(valor) {
  const texto = String(valor ?? '').trim()
  return /^[1-9]\d{0,9}$/.test(texto) ? Number(texto) : null
}

/** Devuelve el id guardado, o null si falta o no es un entero positivo. */
export function leerRestauranteId(almacenamiento = globalThis.localStorage) {
  return validarId(almacenamiento.getItem(LLAVE))
}

export function guardarRestauranteId(valor, almacenamiento = globalThis.localStorage) {
  const id = validarId(valor)
  if (id === null) throw new TypeError('El número de restaurante debe ser un entero positivo')
  almacenamiento.setItem(LLAVE, String(id))
  return id
}

export function encabezadosIdentidad(restauranteId) {
  return { 'X-Restaurante-Id': String(restauranteId) }
}
