// Navegación con hash, sin librería: funciona igual sin señal porque nunca pide otra página.

import { useSyncExternalStore } from 'react'

const PANTALLAS = ['pedidos', 'disponibles', 'cierre', 'configuracion']

/** Función pura: '#/pedidos/7' → { pantalla: 'detalle', pedidoId: 7 }. Lo desconocido lleva a pedidos. */
export function leerRuta(hash) {
  const detalle = /^#\/pedidos\/([1-9]\d{0,9})$/.exec(hash)
  if (detalle) return { pantalla: 'detalle', pedidoId: Number(detalle[1]) }
  const nombre = /^#\/([a-z]+)$/.exec(hash)?.[1]
  return { pantalla: PANTALLAS.includes(nombre) ? nombre : 'pedidos' }
}

const PANTALLAS_RESTAURANTE = ['pedidos', 'nuevo', 'ventas', 'reclamos', 'configuracion']

/** '#/restaurante/pedidos/7' → { pantalla: 'detalle', pedidoId: 7 }. Devuelve null si no es una ruta del restaurante. */
export function leerRutaRestaurante(hash) {
  const partes = /^#\/restaurante(?:\/(.*))?$/.exec(hash)
  if (!partes) return null
  const detalle = /^pedidos\/([1-9]\d{0,9})$/.exec(partes[1])
  if (detalle) return { pantalla: 'detalle', pedidoId: Number(detalle[1]) }
  return { pantalla: PANTALLAS_RESTAURANTE.includes(partes[1]) ? partes[1] : 'pedidos' }
}

const PANTALLAS_ADMIN = ['pedidos', 'solicitudes', 'restaurantes', 'repartidores', 'tarifas', 'cortes', 'reclamos', 'reportes']

/** '#/admin/restaurantes/7' → { pantalla: 'restaurantes', id: 7 }. Devuelve null si no es una ruta del administrador. */
export function leerRutaAdmin(hash) {
  const partes = /^#\/admin(?:\/(.*))?$/.exec(hash)
  if (!partes) return null
  const detalle = /^(restaurantes|repartidores)\/([1-9]\d{0,9})$/.exec(partes[1])
  if (detalle) return { pantalla: detalle[1], id: Number(detalle[2]) }
  return { pantalla: PANTALLAS_ADMIN.includes(partes[1]) ? partes[1] : 'pedidos' }
}

/** Pantallas que se abren sin sesión: el enlace para crear la contraseña, la solicitud y el aviso. null si es otra ruta. */
export function leerRutaPublica(hash) {
  if (hash === '#/solicitud') return { pantalla: 'solicitud' }
  if (hash === '#/privacidad') return { pantalla: 'privacidad' }
  const token = /^#\/activar\/([\w-]+)$/.exec(hash)?.[1]
  return token ? { pantalla: 'activar', token } : null
}

// --- Rol ---

export const INICIO_POR_ROL = {
  administrador: '#/admin/pedidos',
  restaurante: '#/restaurante/pedidos',
  repartidor: '#/pedidos',
}

/** Las rutas sin prefijo son del repartidor. */
export function rolDeRuta(hash) {
  if (leerRutaAdmin(hash)) return 'administrador'
  return leerRutaRestaurante(hash) ? 'restaurante' : 'repartidor'
}

/**
 * Rol cuyas pantallas se muestran: el de la ruta si tiene sesión; si no, el que la tenga. null: hay que entrar.
 * @param conSesion roles con sesión en este equipo
 */
export function elegirRol(hash, conSesion) {
  const rol = rolDeRuta(hash)
  if (conSesion.includes(rol)) return rol
  return Object.keys(INICIO_POR_ROL).find((r) => conSesion.includes(r)) ?? null
}

function suscribir(avisar) {
  window.addEventListener('hashchange', avisar)
  return () => window.removeEventListener('hashchange', avisar)
}

export function useHash() {
  return useSyncExternalStore(suscribir, () => window.location.hash)
}

export function irA(hash) {
  window.location.hash = hash
}

/** Como irA, pero "Atrás" no regresa a la ruta anterior. */
export function reemplazarRuta(hash) {
  window.location.replace(hash)
}
