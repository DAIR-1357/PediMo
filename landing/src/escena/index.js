import {
  ACESFilmicToneMapping, DirectionalLight, Fog, HemisphereLight, PCFShadowMap, PerspectiveCamera, PMREMGenerator, Scene, SpotLight, Vector3, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { crearCalle } from './calle.js'
import { textura } from './comun.js'
import { crearMoto } from './moto.js'

const VELOCIDAD = 2.6 // metros por segundo
const INICIO = 8.2 // dónde empieza la calle: el mismo cuadro de la imagen fija
const CUADROS_POR_REVISION = 45
const LENTO_MS = 26

function crearCielo() {
  return textura(16, 512, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    for (const [p, color] of [[0, '#0a2c6e'], [0.16, '#1258b8'], [0.32, '#3d95ee'], [0.46, '#a9d2fb'], [0.56, '#ffd9b0'], [1, '#ffe9d2']]) g.addColorStop(p, color)
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
  })
}

function ponerLuces(escena) {
  const sol = new DirectionalLight('#ffc98f', 2.5)
  sol.position.set(7, 6, 7.5)
  sol.castShadow = true
  sol.shadow.mapSize.set(2048, 2048)
  sol.shadow.bias = -0.0004
  sol.shadow.normalBias = 0.03
  sol.shadow.radius = 5
  Object.assign(sol.shadow.camera, { left: -9, right: 9, top: 8, bottom: -5, near: 1, far: 26 })
  const borde = new DirectionalLight('#6db8ff', 1.7)
  borde.position.set(-6, 5, -4)
  const faro = new SpotLight('#ffe9b8', 26, 8, 0.5, 0.8, 1.6)
  faro.position.set(0.75, 1.02, 0)
  faro.target.position.set(4, 0, 0)
  escena.add(new HemisphereLight('#9fcbff', '#2a3458', 0.75), sol, borde, faro, faro.target)
}

/**
 * Dibuja la escena sobre la imagen fija. Se detiene fuera de pantalla y baja la calidad si el equipo va lento.
 * Lanza si no hay WebGL: entonces queda la imagen.
 */
export async function iniciarEscena(contenedor) {
  await document.fonts?.load('800 40px "Outfit Variable"') // para los letreros
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  let densidad = Math.min(devicePixelRatio, 1.75)
  renderer.setPixelRatio(densidad)
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.95
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap

  const escena = new Scene()
  escena.background = crearCielo()
  escena.fog = new Fog('#6faeee', 12, 42)
  const pmrem = new PMREMGenerator(renderer)
  escena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  escena.environmentIntensity = 0.28
  pmrem.dispose()
  ponerLuces(escena)
  const calle = crearCalle()
  const moto = crearMoto()
  escena.add(calle.grupo, moto.grupo)

  const camara = new PerspectiveCamera(30, 1, 0.1, 90)
  const base = new Vector3()
  const mira = new Vector3()
  function ajustar() {
    const { clientWidth: w, clientHeight: h } = contenedor
    if (!w || !h) return
    const alLado = w > 820 // el texto va a la izquierda, la moto a la derecha
    renderer.setSize(w, h, false)
    camara.aspect = w / h
    camara.fov = alLado ? 30 : 34
    base.set(alLado ? 1.9 : 2.4, alLado ? 1.75 : 1.7, alLado ? 8.3 : Math.max(6.4, 5.6 / camara.aspect))
    mira.set(alLado ? -Math.min(1.75, camara.aspect) : -0.05, alLado ? 1.35 : 1.25, 0)
    camara.updateProjectionMatrix()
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

  let t = 0
  let distancia = INICIO
  function dibujar() {
    camara.position.set(base.x + giro.x * 1.5, base.y - giro.y * 0.7, base.z)
    camara.lookAt(mira)
    calle.mover(distancia)
    moto.mover(t, distancia)
    renderer.render(escena, camara)
  }

  const muestras = { suma: 0, n: 0 }
  function cuidarRendimiento(ms) {
    muestras.suma += ms
    if (++muestras.n < CUADROS_POR_REVISION) return
    const lento = muestras.suma / muestras.n > LENTO_MS
    muestras.suma = muestras.n = 0
    if (!lento) return
    if (densidad > 1) {
      densidad = Math.max(1, densidad - 0.4)
      renderer.setPixelRatio(densidad)
      ajustar()
    } else if (renderer.shadowMap.autoUpdate) {
      renderer.shadowMap.autoUpdate = false // la sombra de la moto casi no cambia
    }
  }

  let anterior = null
  function cuadro(ahora) {
    const ms = anterior === null ? 16 : ahora - anterior
    anterior = ahora
    const dt = Math.min(ms, 50) / 1000
    t += dt
    distancia += dt * VELOCIDAD
    giro.x += (cursor.x - giro.x) * Math.min(1, dt * 3)
    giro.y += (cursor.y - giro.y) * Math.min(1, dt * 3)
    dibujar()
    if (ms < 250) cuidarRendimiento(ms)
  }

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
