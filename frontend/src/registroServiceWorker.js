/** Registra public/sw.js solo en el build de producción. En desarrollo no registra ni guarda nada. */
export async function registrarServiceWorker({ produccion, contenedor }) {
  if (!produccion || !contenedor) return false
  try {
    await contenedor.register('/sw.js')
    return true
  } catch (error) {
    console.warn('No se pudo registrar el service worker:', error.message)
    return false
  }
}
