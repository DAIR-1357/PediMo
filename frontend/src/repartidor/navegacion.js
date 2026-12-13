// Enlace para abrir la ruta en Google Maps. Función pura. En el teléfono abre la app si está instalada; si no, la web.

const BASE = 'https://www.google.com/maps/dir/?api=1'

/**
 * @param destino { ubicacion: { latitud, longitud } | null, direccion } Sin punto se busca la dirección escrita
 * @param vehiculo en moto se pide la ruta en auto; en bicicleta se deja el modo que la persona usa en Google Maps
 */
export function enlaceRuta({ ubicacion, direccion }, vehiculo = null) {
  // La dirección escrita casi nunca dice el pueblo: sin él, Google podría llevarlo a otra ciudad.
  const destino = ubicacion ? `${ubicacion.latitud},${ubicacion.longitud}` : `${direccion}, Atliaca, Guerrero`
  return `${BASE}&destination=${encodeURIComponent(destino)}${vehiculo === 'BICICLETA' ? '' : '&travelmode=driving'}`
}

/** Punto suelto en el mapa, para el administrador. */
export const enlacePunto = ({ latitud, longitud }) => `https://www.google.com/maps/search/?api=1&query=${latitud},${longitud}`
