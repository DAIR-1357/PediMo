// Conversión entre lo que se escribe y centavos enteros. Se trabaja con los dígitos: nunca pasa por decimales.

/** '1,250.5' → 125050. Una coma solo se acepta separando miles: '12,5' podría ser 12.5 o un error. */
export function pesosACentavos(texto, nombre) {
  const partes = /^\$?\s*(\d{1,8}|\d{1,3}(?:,\d{3}){1,2})(?:\.(\d{1,2}))?$/.exec(texto.trim())
  if (!partes) throw new Error(`Escribe ${nombre} en pesos, por ejemplo 125.50`)
  const [, enteros, fraccion = ''] = partes
  return Number(enteros.replaceAll(',', '') + fraccion.padEnd(2, '0'))
}

/** 12550 → '125.50' y 2000 → '20', para llenar un campo. */
export function centavosAPesos(centavos) {
  if (!Number.isSafeInteger(centavos) || centavos < 0) throw new TypeError('El monto debe ser un entero de centavos no negativo')
  const digitos = String(centavos).padStart(3, '0')
  const fraccion = digitos.slice(-2)
  return digitos.slice(0, -2) + (fraccion === '00' ? '' : `.${fraccion}`)
}

/** '2,5' → '2.50'. Para distancias y porcentajes, que el servidor recibe como texto. */
export function dosDecimales(texto, mensaje) {
  const partes = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(texto.trim())
  if (!partes) throw new Error(mensaje)
  return `${Number(partes[1])}.${(partes[2] ?? '').padEnd(2, '0')}`
}
