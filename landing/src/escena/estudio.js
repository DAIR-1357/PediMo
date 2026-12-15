// Luz, piso y encuadre de las escenas sueltas. Fondo transparente: el color lo pone la sección.
import { DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, ShadowMaterial } from 'three'
import { textura } from './comun.js'

const FOV = 28

/** @param alcance metros que cubre la sombra alrededor del centro */
export function crearEstudio({ alcance = 4, sol = 2.4 } = {}) {
  const escena = new Scene()
  escena.environmentIntensity = 0.72
  const principal = new DirectionalLight('#fff1de', sol)
  principal.position.set(alcance * 0.8, alcance * 1.7, alcance * 1.1)
  principal.castShadow = true
  principal.shadow.mapSize.set(1024, 1024)
  principal.shadow.bias = -0.0005
  principal.shadow.normalBias = 0.03
  principal.shadow.radius = 5
  Object.assign(principal.shadow.camera, { left: -alcance, right: alcance, top: alcance, bottom: -alcance, near: 0.1, far: alcance * 5 })
  const borde = new DirectionalLight('#6db8ff', 1.5)
  borde.position.set(-5, 4, -5)
  escena.add(new HemisphereLight('#f2f6ff', '#98a3bd', 1.25), principal, principal.target, borde)
  return { escena, camara: new PerspectiveCamera(FOV, 1, 0.1, 200), sol: principal }
}

/** Sombra en un piso invisible: una difusa, que siempre está, y la real, cuando el equipo puede. */
export function crearSombra(ancho, fondo, fuerza = 0.3) {
  const g = new Group()
  const mancha = textura(256, 256, (c) => {
    const d = c.createRadialGradient(128, 128, 10, 128, 128, 126)
    d.addColorStop(0, 'rgba(4,21,58,1)')
    d.addColorStop(0.5, 'rgba(4,21,58,.45)')
    d.addColorStop(1, 'rgba(4,21,58,0)')
    c.fillStyle = d
    c.fillRect(0, 0, 256, 256)
  })
  const difusa = new Mesh(new PlaneGeometry(ancho, fondo), new MeshBasicMaterial({ map: mancha, transparent: true, opacity: fuerza, depthWrite: false }))
  const real = new Mesh(new PlaneGeometry(ancho * 3, fondo * 3), new ShadowMaterial({ color: '#04153a', opacity: fuerza * 0.7, depthWrite: false }))
  real.receiveShadow = true
  difusa.position.y = 0.004
  real.position.y = 0.008
  g.add(difusa, real)
  for (const m of g.children) m.rotation.x = -Math.PI / 2
  return g
}

/**
 * Coloca la cámara para que el objeto llene una zona del cuadro, sin importar el tamaño de la pantalla.
 * @param az giro alrededor, en radianes. @param el elevación
 * @param zona parte del cuadro, en fracciones: { x, y, w, h }
 */
/** La zona, empezando debajo del texto que la tapa. @param arriba fracción del cuadro que ocupa el texto */
export const debajo = (zona, arriba) => {
  const y = Math.max(zona.y, arriba + 0.03)
  return { ...zona, y, h: zona.y + zona.h - y }
}

export function encuadrar(camara, w, h, { centro, az = 0, el = 0.2, alto, ancho, zona = { x: 0, y: 0, w: 1, h: 1 } }) {
  const tan = Math.tan((FOV * Math.PI) / 360)
  const d = Math.max(alto / (2 * tan * zona.h), ancho / (2 * tan * (w / h) * zona.w))
  camara.aspect = w / h
  camara.position.set(centro[0] + Math.sin(az) * Math.cos(el) * d, centro[1] + Math.sin(el) * d, centro[2] + Math.cos(az) * Math.cos(el) * d)
  camara.lookAt(...centro)
  camara.setViewOffset(w, h, -(zona.x + zona.w / 2 - 0.5) * w, -(zona.y + zona.h / 2 - 0.5) * h, w, h)
}
