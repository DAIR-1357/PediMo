// En iPhone no hay app de Pedimo: la web se agrega a la pantalla de inicio, y solo la persona puede hacerlo.

const LLAVE = 'pedimo.guiaIphone'

/** iPhone o iPad fuera de la app instalada. El iPad se anuncia como Mac, pero con pantalla táctil. */
export function puedeAgregarseEnIphone({ navigator = globalThis.navigator, matchMedia = globalThis.matchMedia } = {}) {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
  return ios && navigator.standalone !== true && !matchMedia('(display-mode: standalone)').matches
}

export const guiaCerrada = (almacenamiento = globalThis.localStorage) => almacenamiento.getItem(LLAVE) === 'cerrada'
export const cerrarGuia = (almacenamiento = globalThis.localStorage) => almacenamiento.setItem(LLAVE, 'cerrada')
