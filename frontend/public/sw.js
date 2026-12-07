// Guarda la app (index.html y sus archivos) para abrirla sin señal. Nunca toca /api:
// los pedidos y la cola viven en IndexedDB (src/repartidor/almacen.js).
//
// La app se abre siempre desde lo guardado y se actualiza en segundo plano: con mala señal no hay
// que esperar a la red, y una versión nueva se ve la siguiente vez que se abre.

const CACHE = 'pedimo-app-v2'
const INICIO = '/'
// Con "Vary: Origin", lo guardado no coincidiría con <script crossorigin>, que sí manda Origin,
// y la app quedaría en blanco sin señal. Los archivos llevan su versión en el nombre: se puede ignorar.
const BUSQUEDA = { ignoreVary: true }

/** Archivos propios que pide index.html. */
function archivosDe(html) {
  return [...html.matchAll(/(?:src|href)="(\/[^"/][^"]*)"/g)].map((m) => m[1])
}

async function actualizarApp() {
  const respuesta = await fetch(INICIO, { cache: 'no-store' })
  const html = await respuesta.clone().text()
  // Un portal cautivo también responde 200: solo se guarda si es nuestra página.
  if (!respuesta.ok || respuesta.redirected || !html.includes('id="root"')) throw new Error('Página inesperada')

  const cache = await caches.open(CACHE)
  const archivos = archivosDe(html)
  for (const archivo of archivos) {
    if (await cache.match(archivo, BUSQUEDA)) continue
    const r = await fetch(archivo)
    if (!r.ok || r.headers.get('Content-Type')?.includes('text/html')) throw new Error(`No se pudo guardar ${archivo}`)
    await cache.put(archivo, r)
  }

  // index.html se cambia al final: lo guardado siempre es una versión completa.
  const anterior = await cache.match(INICIO, BUSQUEDA)
  const conservar = new Set([INICIO, ...archivos, ...(anterior ? archivosDe(await anterior.text()) : [])])
  await cache.put(INICIO, respuesta)
  // Se conserva también la versión anterior, que puede estar abierta en este momento.
  for (const peticion of await cache.keys()) {
    if (!conservar.has(new URL(peticion.url).pathname)) await cache.delete(peticion, BUSQUEDA)
  }
}

self.addEventListener('install', (evento) => {
  evento.waitUntil(actualizarApp().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    (async () => {
      for (const nombre of await caches.keys()) {
        if (nombre.startsWith('pedimo-') && nombre !== CACHE) await caches.delete(nombre)
      }
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (evento) => {
  const { request } = evento
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return

  if (request.mode === 'navigate') {
    evento.waitUntil(actualizarApp().catch(() => {})) // sin señal se queda la versión guardada
    evento.respondWith(caches.match(INICIO, BUSQUEDA).then((guardada) => guardada ?? fetch(request)))
    return
  }
  evento.respondWith(caches.match(request, BUSQUEDA).then((guardado) => guardado ?? fetch(request)))
})
