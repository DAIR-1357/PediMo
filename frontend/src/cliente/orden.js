// Cómo se ordenan los negocios del catálogo. Se recuerda mientras la pestaña siga abierta.

const LLAVE = 'pedimo.orden'
export const ORDENES = { NOMBRE: 'Nombre', RAPIDOS: 'Más rápidos', CALIFICADOS: 'Mejor calificados' }

const POR = {
  NOMBRE: () => 0,
  RAPIDOS: (a, b) => a.tiempoMin - b.tiempoMin,
  CALIFICADOS: (a, b) => (b.calificacion?.promedio ?? 0) - (a.calificacion?.promedio ?? 0), // al final, los que tienen pocas
}

/** Los abiertos siempre van primero; los empates, por nombre. No cambia la lista recibida. */
export const ordenarNegocios = (negocios, orden) =>
  [...negocios].sort((a, b) => Number(b.abierto) - Number(a.abierto) || POR[orden](a, b) || a.nombre.localeCompare(b.nombre, 'es'))

export function leerOrden(almacenamiento = globalThis.sessionStorage) {
  const orden = almacenamiento.getItem(LLAVE)
  return Object.hasOwn(ORDENES, orden ?? '') ? orden : 'NOMBRE'
}

export const guardarOrden = (orden, almacenamiento = globalThis.sessionStorage) => almacenamiento.setItem(LLAVE, orden)
