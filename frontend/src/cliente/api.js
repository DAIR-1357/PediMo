// Llamadas del cliente: catálogo (/api/catalogo, sin cuenta) y su cuenta (/api/cliente/cuenta). Necesitan señal.

import { ErrorApi, ORIGEN } from '../repartidor/api.js'
import { leerSesion, vencerSesion } from '../sesion.js'

const ESPERA_MAXIMA_MS = 15_000
const ESPERA_FOTOS_MS = 120_000
const pedirPorRed = (...args) => globalThis.fetch(...args)

/** Un rechazo de la API es ErrorApi 'PETICION' con su respuesta en `datos`, o 'ACCESO' si la sesión ya no sirve. */
async function enviar(fetch, ruta, { metodo, cuerpo, token = null, espera = ESPERA_MAXIMA_MS }) {
  let respuesta
  let texto
  try {
    respuesta = await fetch(ORIGEN + ruta, {
      method: metodo ?? (cuerpo ? 'POST' : 'GET'),
      cache: 'no-store',
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
      signal: AbortSignal.timeout(espera),
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    })
    texto = await respuesta.text()
  } catch {
    throw new ErrorApi('RED', 'Sin conexión con el servidor. Revisa tu señal e intenta de nuevo.')
  }
  let datos = null
  try {
    datos = JSON.parse(texto)
  } catch {
    // Respuesta que no es JSON (proxy, portal cautivo): se trata abajo.
  }
  if (token && respuesta.status === 401 && datos?.ok === false) throw new ErrorApi('ACCESO', 'Tu sesión venció')
  // 503: no se pudo abrir el pago con tarjeta. Si fue al pedir, el servidor ya canceló ese pedido.
  if (((respuesta.status >= 400 && respuesta.status < 500) || respuesta.status === 503) && typeof datos?.error === 'string') {
    throw Object.assign(new ErrorApi('PETICION', datos.error), { datos })
  }
  if (!respuesta.ok || datos?.ok !== true) {
    throw new ErrorApi('SERVIDOR', 'El servidor no respondió bien. Intenta de nuevo en un momento.')
  }
  return datos
}

/** Se puede explorar sin cuenta. */
export function crearApiCatalogo({ fetch = pedirPorRed } = {}) {
  const pedir = (ruta) => enviar(fetch, `/api/catalogo${ruta}`, {})
  return {
    obtenerCategorias: async () => (await pedir('/categorias')).categorias,
    obtenerNegocios: async (categoriaId = null) =>
      (await pedir(`/negocios${categoriaId === null ? '' : `?categoria=${categoriaId}`}`)).negocios,
    obtenerNegocio: async (id) => (await pedir(`/negocios/${id}`)).negocio,
    /** @returns { negocios, productos } */
    buscar: async (texto) => {
      const { negocios, productos } = await pedir(`/buscar?q=${encodeURIComponent(texto)}`)
      return { negocios, productos }
    },
  }
}

export const catalogo = crearApiCatalogo()

/** Solo en desarrollo, con PEDIMO_PAGOS=simulado. @returns true si el pago quedó aprobado */
export async function responderPagoSimulado(id, aprobado, { fetch = pedirPorRed } = {}) {
  return (await enviar(fetch, `/api/pagos/simulado/${id}`, { cuerpo: { aprobado } })).aprobado
}

/** alPerderAcceso se llama cuando la sesión guardada ya no sirve para este cliente. */
export function crearApiCliente(clienteId, { fetch = pedirPorRed, almacenamiento, alPerderAcceso = () => {} } = {}) {
  function sinAcceso() {
    alPerderAcceso()
    return new ErrorApi('ACCESO', 'Tu sesión venció. Vuelve a entrar para continuar.')
  }

  const pedir = (ruta, ...resto) => pedirConSesion(`/api/cliente/cuenta${ruta}`, ...resto)

  async function pedirConSesion(ruta, cuerpo, metodo, espera) {
    const sesion = leerSesion('cliente', almacenamiento)
    if (sesion?.id !== clienteId || sesion.token === null) throw sinAcceso()
    try {
      return await enviar(fetch, ruta, { metodo, cuerpo, token: sesion.token, espera })
    } catch (error) {
      if (error.tipo !== 'ACCESO') throw error
      vencerSesion('cliente', sesion.token, almacenamiento)
      throw sinAcceso()
    }
  }

  return {
    obtenerPerfil: async () => (await pedir('/perfil')).perfil,
    cambiarNombre: async (nombre) => (await pedir('/perfil', { nombre }, 'PATCH')).perfil,
    /** Con un código de WhatsApp. Una vez verificado, queda en la cuenta. */
    pedirCodigoTelefono: (telefono) => pedirConSesion('/api/telefono/codigo', { telefono }),
    verificarTelefono: (telefono, codigo) => pedirConSesion('/api/telefono/verificar', { telefono, codigo }),
    obtenerDirecciones: async () => (await pedir('/direcciones')).direcciones,
    crearDireccion: async (datos) => (await pedir('/direcciones', datos)).direccion,
    editarDireccion: async (id, cambios) => (await pedir(`/direcciones/${id}`, cambios, 'PATCH')).direccion,
    borrarDireccion: (id) => pedir(`/direcciones/${id}`, undefined, 'DELETE'),
    /** @returns ids de los negocios que guardó */
    obtenerFavoritos: async () => (await pedir('/favoritos')).favoritos,
    cambiarFavorito: async (negocioId, guardar) => (await pedir(`/favoritos/${negocioId}`, undefined, guardar ? 'PUT' : 'DELETE')).favoritos,
    cotizar: async (solicitud) => (await pedir('/cotizar', solicitud)).cotizacion,
    /** @returns { pedido, urlPago } urlPago: dónde pagar con tarjeta, o null */
    crearPedido: async (datos) => {
      const { pedido, urlPago = null } = await pedir('/pedidos', datos)
      return { pedido, urlPago }
    },
    obtenerPedidos: async () => (await pedir('/pedidos')).pedidos,
    obtenerPedido: async (id) => (await pedir(`/pedidos/${id}`)).pedido,
    obtenerUbicacion: async (id) => (await pedir(`/pedidos/${id}/ubicacion`)).ubicacion,
    /** Dónde pagar un pedido que sigue esperando el pago. */
    abrirPago: async (id) => (await pedir(`/pedidos/${id}/pago`, {})).urlPago,
    /** @param calificacion { negocio, entrega, comentario } */
    calificarPedido: (id, calificacion) => pedir(`/pedidos/${id}/calificacion`, calificacion),
    obtenerChat: async (id) => (await pedir(`/pedidos/${id}/chat`)).mensajes,
    /** @param mensaje { idRegistro, texto } */
    enviarMensaje: (id, mensaje) => pedir(`/pedidos/${id}/chat`, mensaje),
    marcarLeido: (id, hasta) => pedir(`/pedidos/${id}/chat/leido`, { hasta }),
    /** Solo en la app: el teléfono que recibe los avisos de sus pedidos. */
    guardarTokenPush: async (token) => void (await pedir('/push', { token })),
    /** @returns { pendientes, saldoCentavos, conContrasena, conGoogle } pendientes: por qué todavía no puede */
    obtenerEliminacion: () => pedir('/eliminacion'),
    /** @param identidad { contrasena } o { credencialGoogle } */
    eliminarCuenta: (identidad, aceptaPerderSaldo) => pedir('', { ...identidad, aceptaPerderSaldo }, 'DELETE', ESPERA_FOTOS_MS),
    obtenerReportes: async () => (await pedir('/soporte')).reportes,
    enviarReporte: async (reporte) => (await pedir('/soporte', reporte, 'POST', ESPERA_FOTOS_MS)).reporte,
    /** @param cargoCentavos el que aceptó pagar, si el negocio ya lo aceptó. Sin él solo se cancela gratis */
    cancelarPedido: async (id, cargoCentavos) => (await pedir(`/pedidos/${id}/cancelar`, { cargoCentavos })).pedido,
  }
}
