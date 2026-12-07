// Prepara las fotos en el teléfono antes de enviarlas. Volver a dibujarlas les quita los metadatos, como la ubicación.

const PREFIJO = 'data:image/jpeg;base64,'
const MAXIMO_BYTES = 450 * 1024 // el servidor acepta hasta 500 KB
// Se prueba en orden hasta que la foto pese menos del máximo. Con 1600 px se leen los datos de una credencial.
const INTENTOS = [[1600, 0.82], [1600, 0.65], [1280, 0.6], [1000, 0.5], [800, 0.4]]

export const urlDeImagen = (imagen) => PREFIJO + imagen

/** Medidas con el lado mayor en `lado`, sin agrandar. Función pura. */
export function ajustarMedidas({ width, height }, lado) {
  const escala = Math.min(1, lado / Math.max(width, height))
  return { width: Math.max(1, Math.round(width * escala)), height: Math.max(1, Math.round(height * escala)) }
}

function dibujar(mapa, lado, calidad) {
  const { width, height } = ajustarMedidas(mapa, lado)
  const lienzo = Object.assign(document.createElement('canvas'), { width, height })
  const contexto = lienzo.getContext('2d')
  contexto.fillStyle = '#fff' // lo transparente de un PNG quedaría negro
  contexto.fillRect(0, 0, width, height)
  contexto.drawImage(mapa, 0, 0, width, height)
  return lienzo.toDataURL('image/jpeg', calidad).slice(PREFIJO.length)
}

/** @returns el JPEG en base64, listo para enviar */
export async function prepararFoto(archivo) {
  let mapa
  try {
    mapa = await createImageBitmap(archivo)
  } catch {
    throw new Error('No se pudo leer esa foto. Elige otra o tómala de nuevo.')
  }
  try {
    for (const [lado, calidad] of INTENTOS) {
      const imagen = dibujar(mapa, lado, calidad)
      if (imagen !== '' && imagen.length * 0.75 <= MAXIMO_BYTES) return imagen
    }
  } finally {
    mapa.close()
  }
  throw new Error('Esa foto pesa demasiado. Elige otra.')
}
