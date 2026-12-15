// Llamadas a /api/restaurante. Necesitan señal: no hay cola ni datos guardados en el teléfono.

import { ErrorApi } from '../repartidor/api.js'
import { leerSesion, vencerSesion } from '../sesion.js'

const BASE = (import.meta.env?.VITE_API_URL ?? '') + '/api/restaurante'
const ESPERA_MAXIMA_MS = 15_000
const ESPERA_FOTO_MS = 60_000

/** alPerderAcceso se llama cuando la sesión guardada ya no sirve para este restaurante. */
export function crearApiRestaurante(
  restauranteId,
  { fetch = (...args) => globalThis.fetch(...args), almacenamiento, alPerderAcceso = () => {} } = {},
) {
  function sinAcceso() {
    alPerderAcceso()
    return new ErrorApi('ACCESO', 'Tu sesión venció. Vuelve a entrar para continuar.')
  }

  async function pedir(ruta, cuerpo, metodo = cuerpo ? 'POST' : 'GET', espera = ESPERA_MAXIMA_MS) {
    const sesion = leerSesion('restaurante', almacenamiento)
    if (sesion?.id !== restauranteId || sesion.token === null) throw sinAcceso()

    let respuesta
    let texto
    try {
      respuesta = await fetch(BASE + ruta, {
        method: metodo,
        cache: 'no-store',
        headers: {
          Authorization: `Bearer ${sesion.token}`,
          ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
        },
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
    if (respuesta.status === 401 && datos?.ok === false) {
      vencerSesion('restaurante', sesion.token, almacenamiento)
      throw sinAcceso()
    }
    // PETICION solo si lo dijo la API: únicamente entonces se sabe que no se guardó nada.
    if (respuesta.status >= 400 && respuesta.status < 500 && typeof datos?.error === 'string') {
      throw new ErrorApi('PETICION', datos.error)
    }
    if (!respuesta.ok || datos?.ok !== true) {
      throw new ErrorApi('SERVIDOR', 'El servidor no respondió bien. Intenta de nuevo en un momento.')
    }
    return datos
  }

  return {
    /** Teléfono que recibe los avisos de pedidos de la app. */
    guardarTokenPush: async (token) => void (await pedir('/push', { token })),
    obtenerPerfil: async () => (await pedir('/perfil')).perfil,
    obtenerFoto: async ({ id }) => (await pedir(`/perfil/fotos/${id}`)).imagen,
    obtenerMenu: async () => (await pedir('/menu')).productos,
    obtenerProductos: async () => (await pedir('/productos')).productos,
    crearProducto: (datos) => pedir('/productos', datos),
    editarProducto: (id, cambios) => pedir(`/productos/${id}`, cambios, 'PATCH'),
    /** La lista completa de grupos: lo que falte se quita. */
    cambiarOpciones: (id, grupos) => pedir(`/productos/${id}/opciones`, { grupos }, 'PUT'),
    /** imagen: JPEG en base64; null la quita. */
    cambiarFotoProducto: async (id, imagen) => (await pedir(`/productos/${id}/imagen`, { imagen }, 'PUT', ESPERA_FOTO_MS)).producto,
    obtenerPromociones: async () => (await pedir('/promociones')).promociones,
    crearPromocion: (datos) => pedir('/promociones', datos),
    editarPromocion: (id, cambios) => pedir(`/promociones/${id}`, cambios, 'PATCH'),
    /** @returns { tienda, categorias } */
    obtenerTienda: async () => {
      const { tienda, categorias } = await pedir('/tienda')
      return { tienda, categorias }
    },
    editarTienda: (cambios) => pedir('/tienda', cambios, 'PATCH'),
    /** tipo: 'portada' o 'logo'. imagen: JPEG en base64; null la quita. */
    cambiarImagen: (tipo, imagen) => pedir(`/imagenes/${tipo}`, { imagen }, 'PUT', ESPERA_FOTO_MS),
    /** Uno programado no lleva minutos. */
    /** @param quitar renglones agotados, si el cliente permitió mandar lo demás */
    aceptarPedido: (id, minutos, quitar = []) => pedir(`/pedidos/${id}/aceptar`, { minutos, ...(quitar.length > 0 && { quitar }) }),
    rechazarPedido: (id, motivo) => pedir(`/pedidos/${id}/rechazar`, { motivo }),
    cotizar: ({ dia, distanciaKm, productos }) => pedir('/pedidos/cotizar', { dia, distanciaKm, productos }),
    registrarPedido: async (registro) => (await pedir('/pedidos', registro)).pedido,
    obtenerPedidos: async (dia) => (await pedir(`/pedidos?dia=${encodeURIComponent(dia)}`)).pedidos,
    obtenerPedido: async (id) => (await pedir(`/pedidos/${id}`)).pedido,
    reenviarMensaje: (id) => pedir(`/pedidos/${id}/reenviar`, {}),
    corregirTelefono: (id, telefono) => pedir(`/pedidos/${id}/telefono`, { telefono }),
    /** @returns { negocio, ubicacion } ubicacion: del repartidor mientras va por el pedido; si no, null */
    obtenerUbicacion: async (id) => {
      const { negocio, ubicacion } = await pedir(`/pedidos/${id}/ubicacion`)
      return { negocio, ubicacion }
    },
    /** Al cliente si pasa por él; si no, al repartidor. */
    avisarListo: (id) => pedir(`/pedidos/${id}/listo`, {}),
    // De los pedidos que el cliente recoge en el negocio.
    entregarPedido: (id, claveEntrega, edadConfirmada = false) => pedir(`/pedidos/${id}/entregar`, { claveEntrega, ...(edadConfirmada && { edadConfirmada }) }),
    /** @param menor llegó, pero es menor de edad o no se identificó */
    reportarNoRecogido: (id, menor = false) => pedir(`/pedidos/${id}/no-recogido`, menor ? { menor } : {}),
    cancelarPedido: (id, motivo) => pedir(`/pedidos/${id}/cancelar`, { motivo }),
    obtenerVentas: (dia) => pedir(`/ventas?dia=${encodeURIComponent(dia)}`),
    obtenerCorte: (semana) => pedir(`/corte?semana=${encodeURIComponent(semana)}`),
    /** @returns { actual, anterior } */
    obtenerAnalisis: (semana) => pedir(`/analisis?semana=${encodeURIComponent(semana)}`),
    /** @returns { resumen: { promedio, cantidad } | null, comentarios } */
    obtenerOpiniones: () => pedir('/opiniones'),
    /** @returns { datos, regimenes, porFacturar, facturas } datos: null si no los ha guardado */
    obtenerFacturacion: () => pedir('/facturacion'),
    guardarDatosFiscales: (datos) => pedir('/facturacion/datos', datos, 'PUT'),
    pedirFactura: (semana) => pedir('/facturacion/solicitudes', { semana }),
    // Archivos: cada uno devuelve la ruta que abre abrirArchivo() en descargas.js.
    descargarPedidos: async (desde, hasta) => (await pedir('/descargas', { tipo: 'PEDIDOS', desde, hasta })).ruta,
    descargarCorte: async (semana) => (await pedir('/descargas', { tipo: 'CORTE', semana })).ruta,
    descargarFactura: async (facturaId, formato) => (await pedir('/descargas', { tipo: 'FACTURA', facturaId, formato })).ruta,
    imprimirPedido: async (pedidoId, ancho) => (await pedir('/descargas', { tipo: 'COMANDA', pedidoId, ancho })).ruta,
    obtenerEmpleados: async () => (await pedir('/empleados')).empleados,
    /** @returns activacion { token, telefono, venceEn }: para enviarle el enlace donde elige cómo entrar */
    crearEmpleado: async (datos) => (await pedir('/empleados', datos)).activacion,
    enlaceEmpleado: async (id, telefono) => (await pedir(`/empleados/${id}/activacion`, { telefono })).activacion,
    quitarEmpleado: (id) => pedir(`/empleados/${id}`, undefined, 'DELETE'),
    obtenerReclamos: async () => (await pedir('/reclamos')).reclamos,
    obtenerEliminacion: () => pedir('/eliminacion'),
    /** @param identidad { contrasena } o { credencialGoogle } */
    pedirEliminacion: (identidad) => pedir('/eliminacion', identidad),
    retirarEliminacion: () => pedir('/eliminacion', undefined, 'DELETE'),
    obtenerReportes: async () => (await pedir('/soporte')).reportes,
    enviarReporte: async (reporte) => (await pedir('/soporte', reporte)).reporte,
  }
}
