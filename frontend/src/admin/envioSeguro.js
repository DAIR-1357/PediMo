// Registro de dinero que no se debe duplicar. Si no se sabe si el servidor lo guardó, queda anotado en la pestaña y solo
// se puede repetir igual (mismo idRegistro y datos), aunque se recargue o se cambie de pantalla.

/**
 * @param prefijo llave en el almacenamiento; se guarda uno por repartidor
 * @param limpiar (datos) => los campos que se envían, o null si no son válidos
 * @param registrar (api, repartidorId, envio) => Promise con lo que guardó el servidor
 */
export function crearEnvioSeguro({ prefijo, limpiar, registrar }) {
  const llave = (repartidorId) => `${prefijo}.${repartidorId}`
  return {
    /** Devuelve el envío sin respuesta o null. */
    leer(repartidorId, almacenamiento = globalThis.sessionStorage) {
      try {
        return limpiar(JSON.parse(almacenamiento.getItem(llave(repartidorId))))
      } catch {
        return null
      }
    },
    /** Devuelve lo guardado. Si falla, leer() dice si quedó en duda. */
    async enviar(api, repartidorId, datos, almacenamiento = globalThis.sessionStorage) {
      const envio = limpiar(datos)
      // Se anota antes de enviar: cubre también que la página se cierre a medio envío.
      almacenamiento.setItem(llave(repartidorId), JSON.stringify(envio))
      try {
        const guardado = await registrar(api, repartidorId, envio)
        almacenamiento.removeItem(llave(repartidorId))
        return guardado
      } catch (error) {
        // Si la API lo rechazó, no se guardó: se puede corregir.
        if (error.tipo === 'PETICION') almacenamiento.removeItem(llave(repartidorId))
        throw error
      }
    },
  }
}
