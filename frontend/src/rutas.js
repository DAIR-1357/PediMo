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

const PANTALLAS_ADMIN = ['pedidos', 'restaurantes', 'repartidores', 'tarifas', 'cortes', 'reclamos', 'reportes']

/** '#/admin/restaurantes/7' → { pantalla: 'restaurantes', id: 7 }. Devuelve null si no es una ruta del administrador. */
export function leerRutaAdmin(hash) {
  const partes = /^#\/admin(?:\/(.*))?$/.exec(hash)
  if (!partes) return null
  const detalle = /^(restaurantes|repartidores)\/([1-9]\d{0,9})$/.exec(partes[1])
  if (detalle) return { pantalla: detalle[1], id: Number(detalle[2]) }
  return { pantalla: PANTALLAS_ADMIN.includes(partes[1]) ? partes[1] : 'pedidos' }
}

/** Sin repartidor configurado, cualquier ruta lleva a configuración. */
export function resolverRuta(hash, repartidorId) {
  return repartidorId === null ? { pantalla: 'configuracion' } : leerRuta(hash)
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
