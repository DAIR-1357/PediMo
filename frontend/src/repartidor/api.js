// Llamadas a /api/repartidor. Todo fallo se convierte en ErrorApi para decidir si se reintenta.

import { leerSesion, vencerSesion } from '../sesion.js'

// Vacío por defecto: mismo origen que la página. Node (pruebas) no tiene import.meta.env.
export const ORIGEN = import.meta.env?.VITE_API_URL ?? globalThis.process?.env?.VITE_API_URL ?? ''
const BASE = ORIGEN + '/api/repartidor'
const ESPERA_MAXIMA_MS = 15_000
const ESPERA_FOTOS_MS = 120_000

/**
 * tipo:
 * - RED: no hubo respuesta (sin señal o tiempo agotado).
 * - SERVIDOR: fallo pasajero o respuesta que no es la de la API.
 * - PETICION: el servidor no aceptó la petición (por ejemplo, repartidor suspendido).
 * - ACCESO: no hay sesión o venció; hay que volver a entrar.
 */
export class ErrorApi extends Error {
  constructor(tipo, mensaje) {
    super(mensaje)
    this.name = 'ErrorApi'
    this.tipo = tipo
  }
}

function esPasajero(status) {
  return status >= 500 || status === 401 || status === 408 || status === 429
}

/** alPerderAcceso se llama cuando la sesión guardada ya no sirve para este repartidor. */
export function crearApi({ fetch = (...args) => globalThis.fetch(...args), almacenamiento, alPerderAcceso = () => {} } = {}) {
  function sinAcceso() {
    alPerderAcceso()
    return new ErrorApi('ACCESO', 'Tu sesión venció. Vuelve a entrar para continuar.')
  }

  async function pedir(repartidorId, ruta, cuerpo, espera = ESPERA_MAXIMA_MS, metodo = cuerpo ? 'POST' : 'GET') {
    // La sesión debe ser de quien hizo el cambio: la cola de uno nunca sale con el token de otro.
    const sesion = leerSesion('repartidor', almacenamiento)
    if (sesion?.id !== repartidorId || sesion.token === null) throw sinAcceso()

    const opciones = {
      method: metodo,
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${sesion.token}`,
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      },
      signal: AbortSignal.timeout(espera),
      ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    }

    let respuesta
    let texto
    try {
      respuesta = await fetch(BASE + ruta, opciones)
      texto = await respuesta.text() // la señal también puede caerse a media respuesta
    } catch {
      throw new ErrorApi('RED', 'Sin conexión con el servidor')
    }

    // Si la sesión se cerró mientras llegaba la respuesta, no se usa: guardaría otra vez los pedidos ya borrados.
    // Un cambio enviado se queda en la cola y se reenvía con el mismo idCambio, que no lo duplica.
    if (leerSesion('repartidor', almacenamiento)?.token !== sesion.token) throw sinAcceso()

    let datos = null
    try {
      datos = JSON.parse(texto)
    } catch {
      // Respuesta que no es JSON (proxy, portal cautivo): se trata abajo.
    }
    // Un 401 que no viene de la API (proxy, portal cautivo) no vence la sesión.
    if (respuesta.status === 401 && datos?.ok === false) {
      vencerSesion('repartidor', sesion.token, almacenamiento)
      throw sinAcceso()
    }
    if (!respuesta.ok) {
      const tipo = esPasajero(respuesta.status) ? 'SERVIDOR' : 'PETICION'
      throw new ErrorApi(tipo, datos?.error || `El servidor respondió ${respuesta.status}`)
    }
    if (datos?.ok !== true) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
    return datos
  }

  async function pedirDisponibilidad(repartidorId, cuerpo, ruta = '/disponibilidad') {
    const { disponibleHasta, aceptaAutomatico, documentosVencidos, selfie, selfieRechazada } = await pedir(repartidorId, ruta, cuerpo)
    if (disponibleHasta !== null && typeof disponibleHasta !== 'string') throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
    return { disponibleHasta, aceptaAutomatico: aceptaAutomatico === true, documentosVencidos: documentosVencidos ?? null, selfie: selfie ?? null, selfieRechazada: selfieRechazada === true }
  }

  return {
    obtenerDisponibilidad: (repartidorId) => pedirDisponibilidad(repartidorId),
    cambiarDisponibilidad: (repartidorId, disponible) => pedirDisponibilidad(repartidorId, { disponible }),
    cambiarAutomatico: (repartidorId, activo) => pedirDisponibilidad(repartidorId, { activo }, '/automatico'),
    /** @returns { hoy, dias: [{ dia, horas }] | null, negocios } */
    async obtenerDemanda(repartidorId) {
      const datos = await pedir(repartidorId, '/demanda')
      if (!Array.isArray(datos.negocios)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos
    },
    /** @returns { aseguradora, poliza, telefono, venceEn, pasos } o null si no hay uno vigente */
    obtenerSeguro: async (repartidorId) => ({ seguro: (await pedir(repartidorId, '/seguro')).seguro ?? null }),
    guardarTokenPush: async (repartidorId, token) => void (await pedir(repartidorId, '/push', { token })),
    async obtenerPedidos(repartidorId) {
      const datos = await pedir(repartidorId, '/pedidos')
      if (!Array.isArray(datos.pedidos)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return { pedidos: datos.pedidos, sincronizadoEn: datos.sincronizadoEn }
    },
    async obtenerDisponibles(repartidorId) {
      const datos = await pedir(repartidorId, '/pedidos/disponibles')
      if (!Array.isArray(datos.pedidos)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos.pedidos
    },
    async tomarPedido(repartidorId, pedidoId) {
      const datos = await pedir(repartidorId, `/pedidos/${pedidoId}/tomar`, {})
      if (!datos.pedido) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos.pedido
    },
    confirmarPedido: (repartidorId, pedidoId) => pedir(repartidorId, `/pedidos/${pedidoId}/confirmar`, {}),
    avisarEspera: (repartidorId, pedidoId) => pedir(repartidorId, `/pedidos/${pedidoId}/espera`, {}),
    /** @param punto { latitud, longitud } o null: el servidor usa la última que compartió */
    avisarEmergencia: (repartidorId, punto) => pedir(repartidorId, '/emergencia', punto ?? {}),
    async obtenerCierre(repartidorId, dia) {
      const datos = await pedir(repartidorId, `/cierre?dia=${encodeURIComponent(dia)}`)
      for (const monto of ['efectivoAEntregar', 'ganancias', 'totalCobrado']) {
        if (!Number.isSafeInteger(datos[monto]?.centavos)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      }
      return datos
    },
    /** @param semana cualquier día de ella, AAAA-MM-DD; null: la actual */
    async obtenerGanancias(repartidorId, semana) {
      const datos = await pedir(repartidorId, `/ganancias${semana ? `?semana=${encodeURIComponent(semana)}` : ''}`)
      if (!Array.isArray(datos.pedidos) || !Number.isSafeInteger(datos.total?.totalCentavos)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos
    },
    /** @returns { datos, concepto, fichaDisponible, depositos } */
    async obtenerDepositos(repartidorId) {
      const datos = await pedir(repartidorId, '/depositos')
      if (!Array.isArray(datos.depositos)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos
    },
    enviarDeposito: (repartidorId, deposito) => pedir(repartidorId, '/depositos', deposito, ESPERA_FOTOS_MS),
    /** @returns { url, montoCentavos, venceEn } */
    async crearFicha(repartidorId) {
      const datos = await pedir(repartidorId, '/depositos/ficha', {})
      if (!/^https?:\/\//.test(datos.url)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos
    },
    /** null si no hay bono por invitar */
    obtenerInvitacion: async (repartidorId) => (await pedir(repartidorId, '/invitacion')).invitacion,
    obtenerClabe: (repartidorId) => pedir(repartidorId, '/clabe'),
    guardarClabe: (repartidorId, datos) => pedir(repartidorId, '/clabe', datos),
    async obtenerCuenta(repartidorId) {
      const datos = await pedir(repartidorId, '/cuenta')
      if (!Number.isSafeInteger(datos.pendienteCentavos) || !Array.isArray(datos.pagos) || !Array.isArray(datos.cancelaciones)) {
        throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      }
      return datos
    },
    obtenerPerfil: async (repartidorId) => (await pedir(repartidorId, '/perfil')).perfil,
    guardarPerfil: async (repartidorId, datos) => (await pedir(repartidorId, '/perfil', datos, ESPERA_FOTOS_MS)).perfil,
    obtenerFoto: async (repartidorId, tipo) => (await pedir(repartidorId, `/perfil/fotos/${tipo}`, undefined, ESPERA_FOTOS_MS)).imagen,
    /** @returns { solicitadaEn } cuándo pidió eliminar su cuenta, o null */
    obtenerEliminacion: (repartidorId) => pedir(repartidorId, '/eliminacion'),
    /** @param identidad { contrasena } o { credencialGoogle } */
    pedirEliminacion: (repartidorId, identidad) => pedir(repartidorId, '/eliminacion', identidad),
    retirarEliminacion: (repartidorId) => pedir(repartidorId, '/eliminacion', undefined, undefined, 'DELETE'),
    async obtenerRevisiones(repartidorId) {
      const datos = await pedir(repartidorId, '/revisiones')
      if (!Array.isArray(datos.revisiones)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos.revisiones
    },
    enviarRevision: (repartidorId, revision) => pedir(repartidorId, '/revisiones', revision, ESPERA_FOTOS_MS),
    async obtenerReportes(repartidorId) {
      const datos = await pedir(repartidorId, '/soporte')
      if (!Array.isArray(datos.reportes)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos.reportes
    },
    enviarReporte: async (repartidorId, reporte) => (await pedir(repartidorId, '/soporte', reporte)).reporte,
    async obtenerChat(repartidorId, pedidoId) {
      const datos = await pedir(repartidorId, `/pedidos/${pedidoId}/chat`)
      if (!Array.isArray(datos.mensajes)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos.mensajes
    },
    enviarMensaje: (repartidorId, pedidoId, mensaje) => pedir(repartidorId, `/pedidos/${pedidoId}/chat`, mensaje),
    marcarLeido: (repartidorId, pedidoId, hasta) => pedir(repartidorId, `/pedidos/${pedidoId}/chat/leido`, { hasta }),
    /** Punto del GPS mientras lleva un pedido. compartir:false si el servidor no lo acepta (no lleva ninguno). */
    async enviarUbicacion(repartidorId, punto) {
      try {
        await pedir(repartidorId, '/ubicacion', punto)
        return { compartir: true }
      } catch (e) {
        if (e instanceof ErrorApi && e.tipo === 'PETICION') return { compartir: false }
        throw e
      }
    },
    async enviarCambios(repartidorId, cambios) {
      const datos = await pedir(repartidorId, '/sincronizar', { cambios })
      if (!Array.isArray(datos.resultados)) throw new ErrorApi('SERVIDOR', 'Respuesta inesperada del servidor')
      return datos.resultados
    },
  }
}
