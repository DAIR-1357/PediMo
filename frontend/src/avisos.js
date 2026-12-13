// Avisos de pedido nuevo en la app instalada (Firebase). En la web no hay.

import { PushNotifications } from '@capacitor/push-notifications'
import { irA } from './rutas.js'

/** La lista de disponibles se vuelve a pedir cuando llega un aviso. */
export const EVENTO_PEDIDO_NUEVO = 'pedimo:pedido-nuevo'

let guardarToken = null

/** Una vez, al abrir la app: el toque que la abrió se entrega en cuanto hay quien lo atienda. */
export function atenderAvisos({ push = PushNotifications, ir = irA, avisar = () => window.dispatchEvent(new Event(EVENTO_PEDIDO_NUEVO)) } = {}) {
  // Si no se pudo guardar, se intenta otra vez al volver a la app (ver useAvisos).
  push.addListener('registration', ({ value }) => guardarToken?.(value).catch(() => {}))
  push.addListener('registrationError', () => console.warn('Firebase no registró este teléfono'))
  push.addListener('pushNotificationReceived', avisar)
  push.addListener('pushNotificationActionPerformed', () => {
    ir('#/disponibles')
    avisar()
  })
}

/**
 * Pide permiso solo la primera vez y registra el teléfono.
 * @param guardar token => Promise; lo envía al servidor con la sesión actual
 * @returns false si la persona no permite las notificaciones
 */
export async function activarAvisos(guardar, push = PushNotifications) {
  guardarToken = guardar
  let { receive } = await push.checkPermissions()
  if (receive === 'prompt') ({ receive } = await push.requestPermissions())
  if (receive !== 'granted') return false
  // El servidor envía a este canal. Importancia 5: suena y aparece sobre lo que se esté viendo.
  await push.createChannel({ id: 'pedidos', name: 'Pedidos nuevos', importance: 5, vibration: true })
  await push.register()
  return true
}

/** Al cerrar la sesión. El servidor también olvida el teléfono, pero sin señal no se entera. */
export async function apagarAvisos(push = PushNotifications) {
  guardarToken = null
  await push.unregister()
  await push.removeAllDeliveredNotifications()
}
