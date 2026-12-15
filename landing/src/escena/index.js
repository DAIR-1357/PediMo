// Portada: Atliaca de noche, vista desde arriba. Cada pedido viaja como una ruta de luz del negocio a la casa.
import { ACESFilmicToneMapping, Color, DirectionalLight, Fog, HemisphereLight, PCFShadowMap, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import { crearAmbiente } from './ambiente.js'
import { crearVigia } from './calidad.js'
import { ceder, PANTALLA_CHICA } from './comun.js'
import { crearMapa } from './mapa.js'
import { mezclar } from './ritmo.js'

const NOCHE = '#0c1b3d'
const INICIO = 14 // segundos ya andados: al abrir, y en la imagen fija, ya hay pedidos en camino

function ponerLuces(escena) {
  // La luna, del lado izquierdo y al frente: alumbra las fachadas que se ven y deja las sombras hacia atrás.
  const luna = new DirectionalLight('#a9bfff', 1.45)
  luna.position.set(-16, 26, 14)
  luna.castShadow = true
  luna.shadow.mapSize.setScalar(PANTALLA_CHICA ? 1024 : 2048)
  luna.shadow.bias = -0.0005
  luna.shadow.normalBias = 0.03
  luna.shadow.radius = 3
  Object.assign(luna.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 90 })
  escena.add(luna, new HemisphereLight('#6f8fdc', '#121728', 0.6))
}

/**
 * Dibuja la escena sobre la imagen fija. Se detiene fuera de pantalla y baja la calidad si el equipo va lento.
 * Lanza si no hay WebGL: entonces queda la imagen.
 */
export async function iniciarEscena(contenedor) {
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  let densidad = Math.min(devicePixelRatio, PANTALLA_CHICA ? 1.5 : 1.75)
  renderer.setPixelRatio(densidad)
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false // el pueblo no se mueve: su sombra se calcula una vez

  // Por partes, con pausas: el teléfono sigue respondiendo mientras se arma.
  const escena = new Scene()
  escena.background = new Color(NOCHE)
  escena.fog = new Fog(NOCHE, 30, 70)
  escena.environment = crearAmbiente(renderer)
  escena.environmentIntensity = 0.22
  ponerLuces(escena)
  await ceder()
  const mapa = crearMapa()
  escena.add(mapa.grupo)
  await ceder()

  const camara = new PerspectiveCamera(32, 1, 0.5, 200)
  let lejos = 30
  function ajustar() {
    const { clientWidth: w, clientHeight: h } = contenedor
    if (!w || !h) return
    const alLado = w > 820 // el texto va a la izquierda y el pueblo se carga a la derecha
    renderer.setSize(w, h, false)
    camara.aspect = w / h
    const tan = Math.tan((camara.fov * Math.PI) / 360)
    const [ancho, alto] = alLado ? [24, 15] : [15, 11]
    lejos = Math.max(alto / (2 * tan), ancho / (2 * tan * camara.aspect * (alLado ? 0.62 : 1)))
    camara.setViewOffset(w, h, alLado ? -0.17 * w : 0, 0, w, h)
    escena.fog.near = lejos * 0.95
    escena.fog.far = lejos * 2.3
  }
  ajustar()
  new ResizeObserver(() => { ajustar(); dibujar() }).observe(contenedor)

  const cursor = { x: 0, y: 0 }
  const giro = { x: 0, y: 0 }
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return
    cursor.x = e.clientX / innerWidth - 0.5
    cursor.y = e.clientY / innerHeight - 0.5
  }, { passive: true })

  let t = INICIO
  const objetivo = new Vector3()
  function dibujar() {
    // Vuela despacio sobre el pueblo; al bajar la página, la cámara desciende y se acerca.
    const baja = Math.min(1, scrollY / (contenedor.clientHeight || 1))
    const az = 0.55 + Math.sin(t * 0.045) * 0.14 + giro.x * 0.3
    const el = mezclar(0.95, 0.55, baja) - giro.y * 0.08 + Math.sin(t * 0.07) * 0.015
    const d = lejos * (1 - baja * 0.3)
    objetivo.set(Math.sin(t * 0.031) * 2.2, 0, Math.cos(t * 0.027) * 1.6 + baja * 2.5)
    camara.position.set(objetivo.x + Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, objetivo.z + Math.cos(az) * Math.cos(el) * d)
    camara.lookAt(objetivo)
    mapa.mover(t)
    renderer.render(escena, camara)
  }

  const vigilar = crearVigia(() => {
    if (densidad <= 1) return
    densidad = Math.max(1, densidad - 0.35)
    renderer.setPixelRatio(densidad)
    ajustar()
  })

  let anterior = null
  function cuadro(ahora) {
    const ms = anterior === null ? 16 : ahora - anterior
    anterior = ahora
    const dt = Math.min(ms, 50) / 1000
    t += dt
    giro.x += (cursor.x - giro.x) * Math.min(1, dt * 3)
    giro.y += (cursor.y - giro.y) * Math.min(1, dt * 3)
    dibujar()
    vigilar(ms)
  }

  await renderer.compileAsync(escena, camara) // sin detener la página mientras prepara los materiales
  renderer.shadowMap.needsUpdate = true
  dibujar()
  contenedor.append(renderer.domElement)
  requestAnimationFrame(() => renderer.domElement.classList.add('dibujada'))

  // Para herramientas/capturar.mjs, que guarda la imagen fija de esta misma escena.
  if (new URLSearchParams(location.search).has('fija')) return

  let visible = false
  function decidir() {
    anterior = null
    renderer.setAnimationLoop(visible && !document.hidden ? cuadro : null)
  }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; decidir() }).observe(contenedor)
  document.addEventListener('visibilitychange', decidir)
}
