import { AdditiveBlending, CanvasTexture, CapsuleGeometry, Matrix4, Mesh, MeshStandardMaterial, RepeatWrapping, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const COLOR = { marino: '#0a2a6b', hondo: '#04153a', electrico: '#0785f9', blanco: '#ffffff', goma: '#12151d', metal: '#c9d4e6' }

/** Teléfono o tableta: menos píxeles en las texturas que se pintan por código, que es lo que más tarda al armar una escena. */
export const PANTALLA_CHICA = matchMedia('(max-width: 820px), (pointer: coarse)').matches
export const detalle = (lado) => (PANTALLA_CHICA ? lado / 2 : lado)

/** Deja que el navegador atienda el scroll y los toques entre un paso pesado y el siguiente. */
export const ceder = () => (globalThis.scheduler?.yield ? scheduler.yield() : new Promise((listo) => setTimeout(listo, 0)))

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

/** Coordenadas de textura en metros, vistas desde el lado al que mira cada cara: un muro grande no estira su textura. */
function medirEnMetros(geometria, metros) {
  const { position: p, normal: n, uv } = geometria.attributes
  for (let i = 0; i < p.count; i += 3) {
    const [x, y, z] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))]
    for (let j = i; j < i + 3; j++) {
      const [u, v] = x > y && x > z ? [p.getZ(j), p.getY(j)] : y > z ? [p.getX(j), p.getZ(j)] : [p.getX(j), p.getY(j)]
      uv.setXY(j, u / metros, v / metros)
    }
  }
}

/** Junta las piezas que comparten material: de cientos de dibujos por cuadro a unos cuantos. */
export function juntar(grupo, { enMetros = true } = {}) {
  const porMaterial = new Map()
  grupo.updateMatrixWorld(true)
  const aGrupo = new Matrix4().copy(grupo.matrixWorld).invert()
  grupo.traverse((m) => {
    if (!m.isMesh) return
    const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(aGrupo.clone().multiply(m.matrixWorld))
    if (enMetros && m.material.userData.metros) medirEnMetros(g, m.material.userData.metros)
    const clave = `${m.material.uuid}-${m.castShadow}`
    if (!porMaterial.has(clave)) porMaterial.set(clave, { mat: m.material, sombra: m.castShadow, partes: [] })
    porMaterial.get(clave).partes.push(g)
    m.geometry.dispose()
  })
  return [...porMaterial.values()].map(({ mat, sombra, partes }) => ({ geometria: mergeGeometries(partes), mat, sombra }))
}

/** Lo mismo, dejando las mallas juntas dentro del grupo. */
export function juntarEn(grupo) {
  const partes = juntar(grupo, { enMetros: false })
  grupo.clear()
  for (const { geometria, mat, sombra } of partes) pieza(grupo, geometria, mat).castShadow = sombra
}

/** Azar que siempre da lo mismo: la calle sale igual en cada visita y en la imagen fija. */
export function crearAzar(semilla) {
  let s = semilla
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

let resplandor
/** Resplandor alrededor de una luz encendida. @param ancho metros @param fuerza 0 a 1 */
export function crearHalo(ancho, fuerza) {
  resplandor ??= textura(128, 128, (c) => {
    const d = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    for (const [p, a] of [[0, 1], [0.12, 0.55], [0.35, 0.16], [0.7, 0.03], [1, 0]]) d.addColorStop(p, `rgba(255,222,160,${a})`)
    c.fillStyle = d
    c.fillRect(0, 0, 128, 128)
  })
  const s = new Sprite(new SpriteMaterial({ map: resplandor, opacity: fuerza, blending: AdditiveBlending, depthWrite: false, fog: false }))
  s.scale.setScalar(ancho)
  return s
}
