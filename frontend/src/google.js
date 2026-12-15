// Entrar con Google. La web usa el botón oficial de Google; la app, el selector de cuentas de Android, porque Google no
// permite entrar desde el navegador interno de una app. Los dos dan la misma credencial, y el servidor la comprueba.

const GUION = 'https://accounts.google.com/gsi/client'
const ESPERA_GUION_MS = 15_000
const NO_CARGO = 'No se pudo abrir Google. Revisa tu señal e intenta de nuevo.'

let guion = null
let iniciadoCon = null
let alRecibir = () => {}

/** Carga el guion de Google una sola vez. Si falla, la siguiente llamada lo intenta de nuevo. */
function cargarGuion() {
  guion ??= new Promise((resolve, reject) => {
    const etiqueta = Object.assign(document.createElement('script'), { src: GUION, async: true })
    const fallar = () => {
      guion = null
      etiqueta.remove()
      reject(new Error(NO_CARGO))
    }
    const limite = setTimeout(fallar, ESPERA_GUION_MS)
    etiqueta.onerror = () => {
      clearTimeout(limite)
      fallar()
    }
    etiqueta.onload = () => {
      clearTimeout(limite)
      resolve()
    }
    document.head.append(etiqueta)
  })
  return guion
}

/**
 * Pone el botón oficial dentro de `lugar`. Solo en la web.
 * @param recibir recibe la credencial cuando la persona elige su cuenta
 * @returns función que quita el botón
 */
export async function ponerBotonGoogle(lugar, clienteId, recibir) {
  await cargarGuion()
  const { id } = window.google.accounts
  alRecibir = recibir // Google guarda una sola función: la del botón que se ve
  if (iniciadoCon !== clienteId) {
    id.initialize({ client_id: clienteId, callback: ({ credential }) => alRecibir(credential), ux_mode: 'popup', auto_select: false })
    iniciadoCon = clienteId
  }
  // En su propio contenedor: al quitarlo no se lleva el de otro que se haya puesto después en el mismo lugar.
  const contenedor = document.createElement('div')
  lugar.append(contenedor)
  id.renderButton(contenedor, { type: 'standard', theme: 'outline', size: 'large', text: 'continue_with', locale: 'es-419', width: Math.min(lugar.clientWidth || 300, 400) })
  return () => {
    if (alRecibir === recibir) alRecibir = () => {}
    contenedor.remove()
  }
}

/** Solo en la app: abre el selector de cuentas. Devuelve la credencial, o null si la persona lo cerró. */
export async function elegirCuentaGoogle(clienteId) {
  const { SocialLogin } = await import('@capgo/capacitor-social-login')
  if (iniciadoCon !== clienteId) {
    // El ID de cliente web: con él, Android entrega una credencial que el servidor reconoce.
    await SocialLogin.initialize({ google: { webClientId: clienteId } })
    iniciadoCon = clienteId
  }
  let respuesta
  try {
    respuesta = await SocialLogin.login({ provider: 'google', options: { style: 'standard', filterByAuthorizedAccounts: false } })
  } catch (error) {
    if (error.code === 'USER_CANCELLED') return null
    throw new Error('No se pudo entrar con Google. Intenta de nuevo o usa tu correo.', { cause: error })
  }
  const credencial = respuesta.result?.idToken
  if (typeof credencial !== 'string') throw new Error('Google no respondió bien. Intenta de nuevo o usa tu correo.')
  return credencial
}
