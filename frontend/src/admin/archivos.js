const MAXIMO = 1024 * 1024 // el mismo límite del servidor

/** @param archivo de un input; sin elegir, llega vacío. @returns su contenido en base64 */
export async function leerBase64(archivo, nombre) {
  if (!archivo || archivo.size === 0) throw new Error(`Elige el ${nombre}`)
  if (archivo.size > MAXIMO) throw new Error(`El ${nombre} pesa más de 1 MB`)
  const bytes = new Uint8Array(await archivo.arrayBuffer())
  let texto = ''
  // Por partes: todo de una vez rebasa el máximo de argumentos.
  for (let i = 0; i < bytes.length; i += 8192) texto += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(texto)
}
