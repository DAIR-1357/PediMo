// Lo que cabe en la caja de Pedimo. Cada objeto mide cerca de 1 y está centrado.
import {
  BoxGeometry, BufferGeometry, CapsuleGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, PlaneGeometry, SphereGeometry,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { COLOR, crearAzar, detalle, dibujarSimbolo, material, pieza, textura, tramo } from './comun.js'
import { barniz, capas } from './superficies.js'

const pintadas = new Map()
/**
 * Pinta una textura punto por punto, una sola vez aunque el objeto salga en dos escenas.
 * @param nombre clave para guardarla @param f (u, v) => [r, g, b], de 0 a 255
 */
function pintar(nombre, lado, f) {
  if (pintadas.has(nombre)) return pintadas.get(nombre)
  const n = detalle(lado)
  const t = textura(n, n, (c) => {
    const datos = c.createImageData(n, n)
    const d = datos.data
    for (let y = 0, k = 0; y < n; y++) {
      for (let x = 0; x < n; x++, k += 4) {
        const [r, g, b] = f(x / n, y / n)
        d[k] = r
        d[k + 1] = g
        d[k + 2] = b
        d[k + 3] = 255
      }
    }
    c.putImageData(datos, 0, 0)
  })
  pintadas.set(nombre, t)
  return t
}
const entreColores = (a, b, q) => a.map((v, i) => v + (b[i] - v) * q)
const escalon = (a, b, x) => { const q = Math.min(1, Math.max(0, (x - a) / (b - a))); return q * q * (3 - 2 * q) }

/** Trozo irregular, como los de carne picada. */
function trozo(azar, tam, tosco = 0.5) {
  const geo = mergeVertices(new IcosahedronGeometry(tam, 2).deleteAttribute('normal').deleteAttribute('uv'))
  const p = geo.attributes.position
  const [a, b, d] = [azar() * 9, azar() * 9, azar() * 9]
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i) / tam, p.getY(i) / tam, p.getZ(i) / tam]
    const k = 1 + tosco * 0.5 * (Math.sin(x * 3.1 + a) * Math.cos(y * 2.7 + b) + Math.sin(z * 4.3 + d + x * 2) * 0.5)
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k)
  }
  geo.computeVertexNormals()
  return geo
}

const R = 0.2
/** Altura del borde de la tortilla doblada en la posición x. */
const doblar = (s) => (Math.abs(s) < (R * Math.PI) / 2
  ? [R * (1 - Math.cos(s / R)), R * Math.sin(s / R)]
  : [R + Math.abs(s) - (R * Math.PI) / 2, Math.sign(s) * (R + (Math.abs(s) - (R * Math.PI) / 2) * 0.12)])

export function crearTaco() {
  const g = new Group()
  const azar = crearAzar(19)
  const [mancha, poro] = [capas(61, 7, 7, 4), capas(67, 24, 24, 3)]
  const tostado = pintar('tortilla', 512, (u, v) => {
    const quemado = escalon(0.56, 0.74, mancha(u, v)) * 0.75 + escalon(0.6, 0.78, poro(u, v)) * 0.35
    return entreColores(entreColores([255, 226, 158], [240, 196, 112], poro(u, v)), [142, 78, 30], Math.min(0.85, quemado))
  })
  const [anillos, gajos, radio] = [18, 96, 0.72]
  const pos = []
  const uv = []
  const idx = []
  for (let i = 0; i <= anillos; i++) {
    for (let j = 0; j <= gajos; j++) {
      const a = (j / gajos) * Math.PI * 2
      const r = (i / anillos) * radio * (1 + (i / anillos) ** 4 * (Math.sin(a * 5) * 0.018 + Math.sin(a * 13 + 1) * 0.01))
      const [x, s] = [r * Math.cos(a), r * Math.sin(a)]
      const [y, z] = doblar(s)
      const onda = (i / anillos) ** 2 * (Math.sin(x * 9 + Math.sign(s)) * 0.022 + Math.sin(x * 21) * 0.007)
      pos.push(x, y, z + onda)
      uv.push(x / radio / 2 + 0.5, s / radio / 2 + 0.5)
      if (i < anillos && j < gajos) {
        const n = i * (gajos + 1) + j
        idx.push(n, n + gajos + 1, n + 1, n + 1, n + gajos + 1, n + gajos + 2)
      }
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  pieza(g, geo, material('#ffffff', { map: tostado, bumpMap: tostado, bumpScale: 1.4, side: DoubleSide, roughness: 0.9 }))
  // Carne dorada, cilantro en hojitas, cebolla y jitomate en cubos, y salsa encima
  const humedo = (color) => barniz(color, { metalness: 0, roughness: 0.5, clearcoat: 0.7, clearcoatRoughness: 0.25 })
  const cubo = () => new RoundedBoxGeometry(0.07, 0.055, 0.06, 2, 0.012)
  const hojita = () => new SphereGeometry(0.055, 8, 5).scale(1, 0.12, 0.62)
  const relleno = [
    ['#8a4319', 30, () => trozo(azar, 0.1), 0.02], ['#5e2a10', 18, () => trozo(azar, 0.08), 0.07], ['#b5602a', 14, () => trozo(azar, 0.07), 0.1],
    ['#4c9a34', 34, hojita, 0.19], ['#2f7a2b', 20, hojita, 0.2], ['#e23a22', 20, cubo, 0.16], ['#fffaf0', 30, cubo, 0.18],
  ]
  for (const [color, n, forma, sube] of relleno) {
    const mat = forma === hojita ? material(color, { roughness: 0.7, side: DoubleSide }) : humedo(color)
    for (let i = 0; i < n; i++) {
      const x = (azar() - 0.5) * 1.16
      const borde = doblar(Math.sqrt(Math.max(0, radio ** 2 - x * x)))[0]
      const m = pieza(g, forma(), mat, [x, Math.max(0.15, borde - 0.16 + sube * (0.4 + azar() * 0.8)), (azar() - 0.5) * 0.21], [azar() * 3, azar() * 3, azar() * 3])
      m.scale.setScalar(0.75 + azar() * 0.5)
    }
  }
  g.children.forEach((m) => { m.position.y -= 0.3 })
  return g
}

export function crearConcha() {
  const g = new Group()
  const [grano, fino] = [capas(73, 9, 9, 4), capas(79, 40, 40, 3)]
  // Cuánta costra hay en un punto visto desde arriba: gajos en abanico, como la concha de mar.
  const costra = (x, z) => {
    const [dx, dz] = [x, z + 1.5]
    const surco = Math.abs(((Math.atan2(dx, dz) / 0.235 + 100) % 1) - 0.5) * 2 // 1 en el centro del surco
    const orilla = 0.9 + (grano(x / 2 + 0.5, z / 2 + 0.5) - 0.5) * 0.22
    return escalon(0.06, 0.24, (1 - surco) * 0.9) * (1 - escalon(orilla - 0.05, orilla + 0.02, Math.hypot(x, z)))
  }
  const color = pintar('concha', 512, (u, v) => {
    const pan = entreColores([214, 142, 70], [168, 94, 38], grano(u, v))
    const azucar = entreColores([255, 168, 188], [244, 124, 154], fino(u, v))
    return entreColores(pan, azucar, costra(u * 2 - 1, v * 2 - 1))
  })
  const relieve = pintar('concha-relieve', 512, (u, v) => {
    const q = costra(u * 2 - 1, v * 2 - 1)
    const alto = 255 * (grano(u, v) * 0.25 + q * (0.35 + fino(u, v) * 0.4))
    return [alto, alto, alto]
  })
  const pan = pieza(g, new SphereGeometry(0.565, 48, 28), barniz('#c98440', { metalness: 0, roughness: 0.7, clearcoat: 0.25, clearcoatRoughness: 0.5 }))
  pan.scale.y = 0.5
  const domo = new SphereGeometry(0.57, 144, 60, 0, Math.PI * 2, 0, Math.PI * 0.5)
  const p = domo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i) / 0.57, p.getZ(i) / 0.57]
    domo.attributes.uv.setXY(i, x / 2 + 0.5, 0.5 - z / 2)
    const k = 1 + costra(x, z) * 0.045
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * (k + 0.02), p.getZ(i) * k)
  }
  domo.computeVertexNormals()
  pieza(g, domo, material('#ffffff', { map: color, bumpMap: relieve, bumpScale: 4, roughness: 0.95 })).scale.y = 0.58
  return g
}

export function crearJitomate() {
  const g = new Group()
  const geo = new SphereGeometry(0.46, 72, 48)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
    const lejos = Math.hypot(x, z)
    const gajo = 1 + (Math.cos(Math.atan2(z, x) * 5) * 0.03 + Math.sin(Math.atan2(z, x) * 2 + 1) * 0.02) * (lejos / 0.46)
    p.setXYZ(i, x * gajo, y * 0.84 - Math.max(0, 0.2 - lejos) * (y > 0 ? 0.55 : 0), z * gajo)
  }
  geo.computeVertexNormals()
  const piel = capas(83, 4, 3, 4)
  const color = pintar('jitomate', 256, (u, v) => entreColores([226, 38, 22], [240, 96, 34], escalon(0.5, 0.8, piel(u, v)) * 0.5 + escalon(0.24, 0.04, v) * 0.4))
  pieza(g, geo, barniz('#ffffff', { map: color, metalness: 0, roughness: 0.35, clearcoatRoughness: 0.1 }))
  const hoja = material('#3d8b37', { roughness: 0.8, side: DoubleSide })
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + (i % 2) * 0.2
    const sepalo = new SphereGeometry(0.17, 18, 8)
    const q = sepalo.attributes.position
    for (let n = 0; n < q.count; n++) {
      const t = q.getX(n) / 0.34 + 0.5
      q.setXYZ(n, q.getX(n), q.getY(n) * 0.1 + Math.sin(t * 3) * 0.035 - t * t * 0.06, q.getZ(n) * 0.36 * (1.25 - t))
    }
    sepalo.computeVertexNormals()
    pieza(g, sepalo, hoja, [Math.cos(a) * 0.16, 0.35, Math.sin(a) * 0.16], [0, -a, 0])
  }
  tramo(g, [0, 0.3, 0], [0.04, 0.46, 0], 0.03, hoja)
  return g
}

export function crearRefresco() {
  const g = new Group()
  const jamaica = barniz('#b3123f', { metalness: 0, emissive: '#5c0017', emissiveIntensity: 0.35 })
  pieza(g, new CylinderGeometry(0.33, 0.25, 0.86, 40), jamaica)
  pieza(g, new CylinderGeometry(0.337, 0.302, 0.4, 40, 1, true), material(COLOR.electrico, { roughness: 0.4 }), [0, 0.03, 0])
  const logo = textura(256, 256, (c) => { c.scale(2.56, 2.56); dibujarSimbolo(c, '#ffffff', '#bfe0ff') })
  pieza(g, new CylinderGeometry(0.341, 0.306, 0.4, 20, 1, true, -0.55, 1.1), material('#ffffff', { map: logo, transparent: true, roughness: 0.4 }), [0, 0.03, 0]).castShadow = false
  pieza(g, new CylinderGeometry(0.35, 0.35, 0.06, 40), material('#ffffff', { roughness: 0.3 }), [0, 0.45, 0])
  pieza(g, new CylinderGeometry(0.28, 0.33, 0.06, 40), material('#f2f6fc', { roughness: 0.3 }), [0, 0.5, 0])
  tramo(g, [0.05, 0.3, 0], [0.14, 0.86, 0], 0.026, material('#ffc53d', { roughness: 0.4 }))
  return g
}

export function crearMedicina() {
  const g = new Group()
  const cara = textura(512, 340, (c, w, h) => {
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#0785f9'
    c.fillRect(0, h - 84, w, 84)
    c.fillRect(62, 66, 44, 128)
    c.fillRect(20, 108, 128, 44)
    c.fillStyle = '#071f50'
    c.font = '700 62px "Outfit Variable", sans-serif'
    c.fillText('Farmacia', 184, 122)
    c.fillStyle = '#b9c8e0'
    c.fillRect(186, 150, 250, 14)
    c.fillRect(186, 178, 180, 14)
  })
  pieza(g, new RoundedBoxGeometry(0.98, 0.64, 0.34, 3, 0.02), material('#ffffff', { roughness: 0.45 }))
  for (const z of [1, -1]) pieza(g, new PlaneGeometry(0.95, 0.61), material('#ffffff', { map: cara, roughness: 0.45 }), [0, 0, z * 0.172], [0, z > 0 ? 0 : Math.PI, 0])
  return g
}

export function crearFlor() {
  const g = new Group()
  const petalo = material('#ffbf1f', { roughness: 0.65 })
  const petaloOscuro = material('#f09a10', { roughness: 0.65 })
  const verde = material('#3d8b37', { roughness: 0.8 })
  const forma = new SphereGeometry(0.16, 20, 10)
  const q = forma.attributes.position
  for (let i = 0; i < q.count; i++) {
    const t = q.getX(i) / 0.32 + 0.5
    q.setXYZ(i, q.getX(i) * 1.2, q.getY(i) * (0.62 - t * t * 0.4), q.getZ(i) * 0.14 + Math.sin(t * 2.6) * 0.04 - Math.abs(q.getY(i)) * 0.25)
  }
  forma.computeVertexNormals()
  const cabeza = new Group()
  cabeza.position.y = 0.3
  cabeza.rotation.x = 0.15
  for (const [n, r, mat, z] of [[16, 0.31, petaloOscuro, -0.03], [14, 0.28, petalo, 0.02]]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + z * 4
      pieza(cabeza, forma, mat, [Math.cos(a) * r, Math.sin(a) * r, z], [Math.sin(i * 5) * 0.2, 0, a + Math.sin(i * 7) * 0.05])
    }
  }
  pieza(cabeza, new SphereGeometry(0.2, 24, 16), material('#4b2a14', { roughness: 1 }), [0, 0, 0.02]).scale.z = 0.4
  const azar = crearAzar(3)
  for (let i = 0; i < 44; i++) {
    const r = 0.17 * Math.sqrt(i / 44)
    pieza(cabeza, new SphereGeometry(0.014, 6, 5), i % 2 ? petaloOscuro : petalo, [Math.cos(i * 2.4) * r, Math.sin(i * 2.4) * r, 0.1 - r * 0.15 + azar() * 0.01])
  }
  g.add(cabeza)
  tramo(g, [0, 0.25, -0.05], [0, -0.75, -0.06], 0.032, verde)
  for (const s of [1, -1]) pieza(g, new SphereGeometry(0.2, 12, 8), verde, [s * 0.17, -0.3 - s * 0.08, -0.05], [0, 0, s * 0.6]).scale.set(1, 0.36, 0.14)
  return g
}

/** Caja de reparto abierta, con tapa que gira atrás. Mide 2 de ancho; su base está en y = 0. */
export function crearCajaAbierta() {
  const grupo = new Group()
  const [a, h, f, g] = [2, 1.45, 1.6, 0.09]
  const fuera = barniz('#ffffff', { metalness: 0, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.3 })
  const dentro = material('#0a3f8f', { roughness: 0.8 })
  const azul = barniz(COLOR.electrico, { metalness: 0 })
  pieza(grupo, new RoundedBoxGeometry(a, g, f, 3, 0.03), fuera, [0, g / 2, 0])
  for (const s of [1, -1]) {
    pieza(grupo, new RoundedBoxGeometry(a, h, g, 3, 0.04), fuera, [0, h / 2, (s * (f - g)) / 2])
    pieza(grupo, new RoundedBoxGeometry(g, h, f, 3, 0.04), fuera, [(s * (a - g)) / 2, h / 2, 0])
    pieza(grupo, new BoxGeometry(a - g * 2, h - 0.12, 0.01), dentro, [0, h / 2, s * (f / 2 - g - 0.006)])
    pieza(grupo, new BoxGeometry(0.01, h - 0.12, f - g * 2), dentro, [s * (a / 2 - g - 0.006), h / 2, 0])
    pieza(grupo, new RoundedBoxGeometry(a + 0.05, 0.13, g + 0.05, 3, 0.03), azul, [0, h - 0.06, (s * (f - g)) / 2])
    pieza(grupo, new RoundedBoxGeometry(g + 0.05, 0.13, f + 0.05, 3, 0.03), azul, [(s * (a - g)) / 2, h - 0.06, 0])
  }
  pieza(grupo, new BoxGeometry(a - g * 2, 0.01, f - g * 2), dentro, [0, g + 0.01, 0])
  const logo = textura(512, 512, (c) => { c.scale(5.12, 5.12); dibujarSimbolo(c, '#071f50', '#0785f9') })
  const calca = new Mesh(new PlaneGeometry(1.05, 1.05), new MeshBasicMaterial({ map: logo, transparent: true, toneMapped: false }))
  calca.position.set(0.02, h / 2 - 0.06, f / 2 + 0.004)
  grupo.add(calca)
  const broche = material('#12151d', { roughness: 0.5 })
  for (const s of [1, -1]) {
    pieza(grupo, new RoundedBoxGeometry(0.17, 0.24, 0.06, 3, 0.02), broche, [s * 0.68, h - 0.16, f / 2 + 0.03])
    for (const z of [1, -1]) pieza(grupo, new RoundedBoxGeometry(0.2, 0.22, 0.2, 4, 0.05), broche, [s * (a / 2 - 0.08), 0.1, z * (f / 2 - 0.08)])
  }
  const tapa = new Group()
  tapa.position.set(0, h + 0.01, -f / 2)
  pieza(tapa, new RoundedBoxGeometry(a + 0.08, 0.17, f + 0.08, 4, 0.06), azul, [0, 0.085, f / 2])
  pieza(tapa, new CapsuleGeometry(0.035, 0.42, 6, 12), material('#ffffff', { roughness: 0.4 }), [0, 0.2, f / 2], [0, 0, Math.PI / 2])
  grupo.add(tapa)
  return { grupo, tapa, alto: h }
}
