// Llamadas a /api/admin. Necesitan señal: no hay cola ni datos guardados en el equipo.

import { ErrorApi } from '../repartidor/api.js'

const BASE = (import.meta.env?.VITE_API_URL ?? '') + '/api/admin'
const ESPERA_MAXIMA_MS = 15_000
const ESPERA_ARCHIVO_MS = 60_000

/** alPerderAcceso se llama con cada 401: la sesión ya no sirve. */
export function crearApiAdmin(token, { alPerderAcceso = () => {}, fetch = (...args) => globalThis.fetch(...args) } = {}) {
  async function pedir(metodo, ruta, cuerpo, espera = ESPERA_MAXIMA_MS) {
    let respuesta
    let texto
    try {
      respuesta = await fetch(BASE + ruta, {
        method: metodo,
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}`, ...(cuerpo ? { 'Content-Type': 'application/json' } : {}) },
        signal: AbortSignal.timeout(espera),
        ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
      })
      texto = await respuesta.text()
    } catch {
      throw new ErrorApi('RED', 'Sin conexión con el servidor. Revisa tu señal e intenta de nuevo.')
    }

    if (respuesta.status === 401) {
      alPerderAcceso()
      throw new ErrorApi('ACCESO', 'Tu sesión venció. Vuelve a entrar.')
    }
    let datos = null
    try {
      datos = JSON.parse(texto)
    } catch {
      // Respuesta que no es JSON (proxy, portal cautivo): se trata abajo.
    }
    if (respuesta.status >= 400 && respuesta.status < 500 && typeof datos?.error === 'string') {
      throw new ErrorApi('PETICION', datos.error)
    }
    if (!respuesta.ok || datos?.ok !== true) {
      throw new ErrorApi('SERVIDOR', 'El servidor no respondió bien. Intenta de nuevo en un momento.')
    }
    return datos
  }

  return {
    obtenerPedidos: (dia) => pedir('GET', `/pedidos?dia=${encodeURIComponent(dia)}`),
    /** De cualquier día: cancelados por resolver y pagos que falta devolver. */
    obtenerPendientes: async () => (await pedir('GET', '/pedidos/pendientes')).pedidos,
    resolverPedido: (id, causa, motivo) => pedir('POST', `/pedidos/${id}/resolver`, { causa, motivo }),
    /** accion: SOLTAR, CANCELAR o ENTREGAR */
    destrabarPedido: (id, accion, motivo) => pedir('POST', `/pedidos/${id}/destrabar`, { accion, motivo }),
    desbloquearPedido: (id) => pedir('POST', `/pedidos/${id}/desbloquear`),
    verClave: async (id, motivo) => (await pedir('POST', `/pedidos/${id}/clave`, { motivo })).claveEntrega,

    obtenerRestaurantes: async () => (await pedir('GET', '/restaurantes')).restaurantes,
    crearRestaurante: async (datos) => (await pedir('POST', '/restaurantes', datos)).restaurante,
    editarRestaurante: (id, cambios) => pedir('PATCH', `/restaurantes/${id}`, cambios),
    cambiarEstadoRestaurante: (id, cambio) => pedir('POST', `/restaurantes/${id}/estado`, cambio),
    obtenerMenu: (id) => pedir('GET', `/restaurantes/${id}/menu`),
    /** @param motivo por qué no se puede vender en la app; null lo vuelve a mostrar */
    ocultarProducto: (id, productoId, motivo) => pedir('PUT', `/restaurantes/${id}/productos/${productoId}/oculto`, { motivo }),

    obtenerRepartidores: async () => (await pedir('GET', '/repartidores')).repartidores,
    crearRepartidor: async (datos) => (await pedir('POST', '/repartidores', datos)).repartidor,
    editarRepartidor: (id, cambios) => pedir('PATCH', `/repartidores/${id}`, cambios),
    cambiarEstadoRepartidor: (id, cambio) => pedir('POST', `/repartidores/${id}/estado`, cambio),

    generarEnlaceRepartidor: async (id, telefono) => (await pedir('POST', `/repartidores/${id}/activacion`, { telefono })).activacion,
    generarEnlaceRestaurante: async (id, telefono) => (await pedir('POST', `/restaurantes/${id}/activacion`, { telefono })).activacion,

    obtenerSolicitudes: async () => (await pedir('GET', '/solicitudes')).solicitudes,
    aprobarSolicitud: (id, datos) => pedir('POST', `/solicitudes/${id}/aprobar`, datos),
    rechazarSolicitud: (id, motivo) => pedir('POST', `/solicitudes/${id}/rechazar`, { motivo }),
    obtenerRechazadas: async () => (await pedir('GET', '/solicitudes/rechazadas')).solicitudes,
    marcarAvisoRechazo: (id, avisado) => pedir('POST', `/solicitudes/${id}/aviso`, { avisado }),

    obtenerFoto: async ({ id }) => (await pedir('GET', `/fotos/${id}`)).imagen,

    obtenerCuenta: (id) => pedir('GET', `/repartidores/${id}/cuenta`),
    registrarEntrega: (id, entrega) => pedir('POST', `/repartidores/${id}/entregas`, entrega),

    registrarPagoRepartidor: (id, pago) => pedir('POST', `/repartidores/${id}/pagos`, pago),
    obtenerPagosRepartidores: () => pedir('GET', '/pagos-repartidores'),

    /** @returns { pendientes, resueltos } */
    obtenerDepositos: () => pedir('GET', '/depositos'),
    aprobarDeposito: (id, montoCentavos) => pedir('POST', `/depositos/${id}/aprobar`, { montoCentavos }),
    rechazarDeposito: (id, motivo) => pedir('POST', `/depositos/${id}/rechazar`, { motivo }),
    /** @returns { datos } null si falta capturarla */
    /** @returns { seguro, vencido } */
    obtenerSeguro: () => pedir('GET', '/seguro'),
    guardarSeguro: (datos) => pedir('PUT', '/seguro', datos),
    obtenerDatosDeposito: () => pedir('GET', '/datos-deposito'),
    guardarDatosDeposito: (datos) => pedir('PUT', '/datos-deposito', datos),

    obtenerCortes: async (semana) => (await pedir('GET', `/cortes?semana=${encodeURIComponent(semana)}`)).cortes,
    generarCorte: (restauranteId, semana) => pedir('POST', '/cortes', { restauranteId, semana }),
    pagarCorte: (id, comprobante) => pedir('POST', `/cortes/${id}/pagar`, { comprobante }),

    /** @returns { pendientes, listas } */
    obtenerFacturas: () => pedir('GET', '/facturas'),
    /** archivos: { pdf, xml } en base64. Si ya tenía, los reemplaza. */
    subirFactura: (id, archivos) => pedir('POST', `/facturas/${id}`, archivos, ESPERA_ARCHIVO_MS),

    obtenerReclamos: async (estado) => (await pedir('GET', `/reclamos${estado ? `?estado=${estado}` : ''}`)).reclamos,
    crearReclamo: (datos) => pedir('POST', '/reclamos', datos),
    aprobarReclamo: (id) => pedir('POST', `/reclamos/${id}/aprobar`),
    rechazarReclamo: (id, motivo) => pedir('POST', `/reclamos/${id}/rechazar`, { motivo }),

    obtenerReportesSoporte: async (estado) => (await pedir('GET', `/soporte${estado ? `?estado=${estado}` : ''}`)).reportes,
    obtenerEmergencias: async () => (await pedir('GET', '/soporte/emergencias')).emergencias,
    /** Solo de un pedido con un reporte. */
    obtenerChat: async (pedidoId) => (await pedir('GET', `/pedidos/${pedidoId}/chat`)).mensajes,
    /** @returns { resumen: { promedio, cantidad } | null, recientes } */
    obtenerCalificaciones: (tipo, id) => pedir('GET', `/${tipo}/${id}/calificaciones`),
    /** @param reembolso { montoCentavos, responsable } o null */
    resolverReporteSoporte: (id, respuesta, reembolso = null) => pedir('POST', `/soporte/${id}/resolver`, { respuesta, ...(reembolso && { reembolso }) }),

    /** Los de la página pública. @param estado PENDIENTE o ATENDIDO */
    obtenerMensajesContacto: async (estado) => (await pedir('GET', `/contacto?estado=${estado}`)).mensajes,
    atenderMensajeContacto: (id) => pedir('POST', `/contacto/${id}/atender`),

    obtenerReporte: (desde, hasta) => pedir('GET', `/reportes?${new URLSearchParams({ desde, hasta })}`),

    /** @returns { pendientes, resueltas } */
    obtenerRevisiones: () => pedir('GET', '/revisiones'),
    aprobarRevision: (id) => pedir('POST', `/revisiones/${id}/aprobar`),
    rechazarRevision: (id, motivo) => pedir('POST', `/revisiones/${id}/rechazar`, { motivo }),

    /** Repartidores y negocios que pidieron eliminar su cuenta. recurso: 'repartidores' o 'restaurantes' */
    obtenerEliminaciones: async () => (await pedir('GET', '/eliminaciones')).cuentas,
    cerrarCuenta: (recurso, id) => pedir('POST', `/eliminaciones/${recurso}/${id}/cerrar`),

    buscarCliente: async (telefono) => (await pedir('GET', `/clientes?${new URLSearchParams({ telefono })}`)).cliente,
    bloquearCliente: (id, motivo) => pedir('POST', `/clientes/${id}/bloquear`, { motivo }),
    obtenerBloqueados: async () => (await pedir('GET', '/clientes/bloqueados')).clientes,
    desbloquearCliente: (id, motivo) => pedir('POST', `/clientes/${id}/desbloquear`, { motivo }),

    obtenerParametros: async () => (await pedir('GET', '/parametros')).parametros,
    guardarParametros: (cambios) => pedir('PATCH', '/parametros', cambios),

    obtenerCupones: async () => (await pedir('GET', '/cupones')).cupones,
    crearCupon: (datos) => pedir('POST', '/cupones', datos),
    editarCupon: (id, cambios) => pedir('PATCH', `/cupones/${id}`, cambios),

    obtenerTarifas: () => pedir('GET', '/tarifas'),
    guardarTarifas: (tramos) => pedir('PUT', '/tarifas', { tramos }),
  }
}
