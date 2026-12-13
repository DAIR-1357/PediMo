// Archivos para bajar o imprimir. El servidor los prepara y da un enlace que vence en 5 minutos (backend/src/descargas.js).

import { esApp } from '../plataforma.js'
import { ORIGEN } from '../repartidor/api.js'

/**
 * Pide el archivo y lo abre. En la web, en otra pestaña que se abre al tocar el botón: si se abriera después de la respuesta,
 * el navegador la bloquearía. En la app de Android, el sistema abre los enlaces de fuera en el navegador, que sí baja e imprime.
 * @param pedir devuelve la ruta del archivo: /api/descargas/...
 */
export async function abrirArchivo(pedir, { app = esApp(), ventana = globalThis.window, origen = ORIGEN } = {}) {
  if (app) {
    ventana.location.href = origen + (await pedir())
    return
  }
  const pestana = ventana.open('', '_blank')
  if (!pestana) throw new Error('Tu navegador bloqueó la ventana. Permite las ventanas emergentes de Pedimo e intenta de nuevo.')
  try {
    pestana.opener = null
    pestana.location.href = (origen || ventana.location.origin) + (await pedir())
  } catch (error) {
    pestana.close()
    throw error
  }
}

const LLAVE_ANCHO = 'pedimo.anchoTicket'
/** mm del papel */
export const ANCHOS_TICKET = [58, 80]

/** El último que se usó en este equipo. Cada uno tiene su impresora. */
export function leerAncho(almacenamiento = globalThis.localStorage) {
  const ancho = Number(almacenamiento.getItem(LLAVE_ANCHO))
  return ANCHOS_TICKET.includes(ancho) ? ancho : ANCHOS_TICKET[0]
}
export const guardarAncho = (ancho, almacenamiento = globalThis.localStorage) => almacenamiento.setItem(LLAVE_ANCHO, String(ancho))
