import { CanvasTexture, CapsuleGeometry, Mesh, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three'

export const COLOR = { marino: '#0a2a6b', hondo: '#04153a', electrico: '#0785f9', blanco: '#ffffff', goma: '#12151d', metal: '#c9d4e6' }

export function material(color, extra = {}) {
  return new MeshStandardMaterial({ color, roughness: 0.75, ...extra })
}

/** Agrega una malla con posición y giro, y la devuelve. */
export function pieza(grupo, geometria, mat, [x, y, z] = [0, 0, 0], [rx, ry, rz] = [0, 0, 0]) {
  const m = new Mesh(geometria, mat)
  m.position.set(x, y, z)
  m.rotation.set(rx, ry, rz)
  m.castShadow = m.receiveShadow = true
  grupo.add(m)
  return m
}

const ARRIBA = new Vector3(0, 1, 0)
/** Cápsula entre dos puntos: brazos, piernas, tubos. */
export function tramo(grupo, desde, hasta, radio, mat) {
  const a = new Vector3(...desde)
  const b = new Vector3(...hasta)
  const eje = b.clone().sub(a)
  const m = pieza(grupo, new CapsuleGeometry(radio, eje.length(), 6, 14), mat)
  m.position.copy(a).add(b).multiplyScalar(0.5)
  m.quaternion.setFromUnitVectors(ARRIBA, eje.normalize())
  return m
}

export function textura(ancho, alto, dibujar, repetir) {
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho
  lienzo.height = alto
  dibujar(lienzo.getContext('2d'), ancho, alto)
  const t = new CanvasTexture(lienzo)
  t.colorSpace = SRGBColorSpace
  t.anisotropy = 4
  if (repetir) {
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.set(...repetir)
  }
  return t
}

/** Los mismos trazos del símbolo de index.html, en un cuadro de 100. */
export function dibujarSimbolo(c, color, lineas) {
  c.lineCap = c.lineJoin = 'round'
  c.strokeStyle = lineas
  c.lineWidth = 7.5
  c.stroke(new Path2D('M26 40H50M15 51H42M23 62H38'))
  c.strokeStyle = color
  c.lineWidth = 13
  c.stroke(new Path2D('M45 25H68C83 25 87 33 84 42C81 53 73 57 62 57H52L44 80'))
}

/** Azar que siempre da lo mismo: la calle sale igual en cada visita y en la imagen fija. */
export function crearAzar(semilla) {
  let s = semilla
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}
