// Navegación con hash, sin librería: funciona igual sin señal porque nunca pide otra página.

import { useSyncExternalStore } from 'react'

const PANTALLAS = ['pedidos', 'disponibles', 'cierre', 'perfil', 'soporte']

/** 'pedidos/7' es el detalle del pedido; 'soporte/7', un reporte sobre él. Devuelve null si es otra ruta. */
function leerRutaDePedido(ruta) {
  const [, pantalla, id] = /^(pedidos|soporte)\/([1-9]\d{0,9})$/.exec(ruta) ?? []
  return id ? { pantalla: pantalla === 'pedidos' ? 'detalle' : 'soporte', pedidoId: Number(id) } : null
}

/** Función pura: '#/pedidos/7' → { pantalla: 'detalle', pedidoId: 7 }. Lo desconocido lleva a pedidos. */
export function leerRuta(hash) {
  const dePedido = leerRutaDePedido(/^#\/(.*)$/.exec(hash)?.[1])
  if (dePedido) return dePedido
  const nombre = /^#\/([a-z]+)$/.exec(hash)?.[1]
  return { pantalla: PANTALLAS.includes(nombre) ? nombre : 'pedidos' }
}

const PANTALLAS_RESTAURANTE = ['pedidos', 'nuevo', 'menu', 'promociones', 'tienda', 'ventas', 'reclamos', 'perfil', 'soporte', 'equipo', 'analisis', 'opiniones', 'facturas']

/** '#/restaurante/pedidos/7' → { pantalla: 'detalle', pedidoId: 7 }. Devuelve null si no es una ruta del restaurante. */
export function leerRutaRestaurante(hash) {
  const partes = /^#\/restaurante(?:\/(.*))?$/.exec(hash)
  if (!partes) return null
  const dePedido = leerRutaDePedido(partes[1])
  if (dePedido) return dePedido
  return { pantalla: PANTALLAS_RESTAURANTE.includes(partes[1]) ? partes[1] : 'pedidos' }
}

const PANTALLAS_ADMIN = ['pedidos', 'solicitudes', 'restaurantes', 'repartidores', 'documentos', 'clientes', 'tarifas', 'reglas', 'cupones', 'cortes', 'depositos', 'facturas', 'reclamos', 'soporte', 'contacto', 'reportes']

/** '#/admin/restaurantes/7' → { pantalla: 'restaurantes', id: 7 }. Devuelve null si no es una ruta del administrador. */
export function leerRutaAdmin(hash) {
  const partes = /^#\/admin(?:\/(.*))?$/.exec(hash)
  if (!partes) return null
  const detalle = /^(restaurantes|repartidores)\/([1-9]\d{0,9})$/.exec(partes[1])
  if (detalle) return { pantalla: detalle[1], id: Number(detalle[2]) }
  return { pantalla: PANTALLAS_ADMIN.includes(partes[1]) ? partes[1] : 'pedidos' }
}

// --- Cliente ---

export const INICIO_CLIENTE = '#/c/inicio'
/** Acceso de repartidores, negocios y administrador. */
export const RUTA_ENTRAR = '#/entrar'

const PANTALLAS_CLIENTE = ['inicio', 'carrito', 'entrar', 'registro', 'confirmar', 'pedidos', 'direcciones', 'perfil', 'soporte']

/**
 * '#/c/negocio/7' → { pantalla: 'negocio', id: 7 }. Devuelve null si no es una ruta del cliente.
 * El servidor arma los enlaces '#/c/pedido/ID' y '#/c/pago-simulado/ID' (backend/src/pagos): no cambiarlos.
 */
export function leerRutaCliente(hash) {
  const partes = /^#\/c(?:\/(.*))?$/.exec(hash)
  if (!partes) return null
  const [, pantalla, id] = /^(negocio|pedido|soporte)\/([1-9]\d{0,9})$/.exec(partes[1]) ?? []
  if (id) return { pantalla, id: Number(id) }
  const [, pago] = /^pago-simulado\/([\w-]{1,64})$/.exec(partes[1]) ?? []
  if (pago) return { pantalla: 'pago-simulado', id: pago }
  return { pantalla: PANTALLAS_CLIENTE.includes(partes[1]) ? partes[1] : 'inicio' }
}

/** Sin nada en la ruta: con sesión de trabajo se abre lo suyo; sin ella, el catálogo. */
export const esRutaVacia = (hash) => ['', '#', '#/'].includes(hash)

/** Pantallas que se abren sin sesión: los enlaces de WhatsApp, el registro y el aviso. null si es otra ruta. */
export function leerRutaPublica(hash) {
  if (hash === '#/registro') return { pantalla: 'registro' }
  if (hash === '#/privacidad') return { pantalla: 'privacidad' }
  if (hash === '#/eliminar-cuenta') return { pantalla: 'eliminar-cuenta' } // la dirección que se le da a Google Play: no cambiarla
  if (hash === '#/cuenta-eliminada') return { pantalla: 'cuenta-eliminada' }
  const [, pantalla, token] = /^#\/(activar|pedido)\/([\w-]+)$/.exec(hash) ?? []
  return token ? { pantalla, token } : null
}

// --- Rol ---

export const INICIO_POR_ROL = {
  administrador: '#/admin/pedidos',
  restaurante: '#/restaurante/pedidos',
  repartidor: '#/pedidos',
  solicitante: '#/solicitud',
}

/** Las rutas sin prefijo son del repartidor. */
export function rolDeRuta(hash) {
  if (hash === INICIO_POR_ROL.solicitante) return 'solicitante'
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
