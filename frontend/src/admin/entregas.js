// Envío de una entrega de efectivo. Si no se sabe si el servidor la guardó, queda anotada en la pestaña y solo se
// puede repetir igual (mismo idRegistro y monto), aunque se recargue o se cambie de pantalla.

const llave = (repartidorId) => `pedimo.entregaSinRespuesta.${repartidorId}`

/** Devuelve { idRegistro, montoCentavos } o null. */
export function leerEntregaSinRespuesta(repartidorId, almacenamiento = globalThis.sessionStorage) {
  try {
    const { idRegistro, montoCentavos } = JSON.parse(almacenamiento.getItem(llave(repartidorId)))
    return typeof idRegistro === 'string' && Number.isSafeInteger(montoCentavos) ? { idRegistro, montoCentavos } : null
  } catch {
    return null
  }
}

/** Devuelve la entrega guardada. Si falla, leerEntregaSinRespuesta dice si quedó en duda. */
export async function enviarEntrega(api, repartidorId, { idRegistro, montoCentavos }, almacenamiento = globalThis.sessionStorage) {
  // Se anota antes de enviar: cubre también que la página se cierre a medio envío.
  almacenamiento.setItem(llave(repartidorId), JSON.stringify({ idRegistro, montoCentavos }))
  try {
    const { entrega } = await api.registrarEntrega(repartidorId, { idRegistro, montoCentavos })
    almacenamiento.removeItem(llave(repartidorId))
    return entrega
  } catch (error) {
    // Si la API la rechazó, no se guardó: se puede corregir.
    if (error.tipo === 'PETICION') almacenamiento.removeItem(llave(repartidorId))
    throw error
  }
}
