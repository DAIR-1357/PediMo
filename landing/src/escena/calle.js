// Calle de pueblo que se repite: casas encaladas con techo de teja, faroles y papel picado.
import {
  BoxGeometry, BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, NoColorSpace,
  PlaneGeometry, Shape, ShapeGeometry, SphereGeometry, TubeGeometry, CatmullRomCurve3, Vector3,
} from 'three'
import { crearAzar, crearHalo, juntar, material, PANTALLA_CHICA, pieza, textura } from './comun.js'
import { acabado } from './superficies.js'

export const LARGO = 25.2
export const FRENTE = -2.9 // donde empiezan las casas
const COPIAS = [-1, 0, 1]

const MUROS = { cal: '#f2ede2', azul: '#2f7fd6', rosa: '#e58a78', ocre: '#e9b252', celeste: '#9cc8ec', verde: '#7fb59a' }
// x: inicio, a: ancho, h: alto del muro
const CASAS = [
  { x: 0, a: 4.2, h: 2.7, muro: 'cal', zocalo: '#b5483a', techo: 'teja', letrero: 'ABARROTES', toldo: '#0785f9' },
  { x: 4.2, a: 3.6, h: 3.5, muro: 'azul', zocalo: '#153f7d', techo: 'azotea' },
  { x: 7.8, a: 4.4, h: 2.6, muro: 'ocre', zocalo: '#9c4f2c', techo: 'teja' },
  { x: 12.2, a: 3.8, h: 2.9, muro: 'cal', zocalo: '#2a5fa8', techo: 'teja', letrero: 'PANADERÍA', toldo: '#d94f45' },
  { x: 16, a: 3.4, h: 3.7, muro: 'rosa', zocalo: '#8f3b34', techo: 'azotea' },
  { x: 19.4, a: 5.8, h: 2.7, muro: 'celeste', zocalo: '#1f5ea8', techo: 'teja' },
]

/** Lo que se ve por una ventana: pared tibia, cortina, una lámpara y una planta en el marco. */
function crearInterior() {
  return textura(256, 300, (c, w, h) => {
    const pared = c.createRadialGradient(150, 96, 8, 140, 130, 230)
    for (const [p, color] of [[0, '#fff0c4'], [0.2, '#ffcf80'], [0.6, '#c77a35'], [1, '#5a2f1a']]) pared.addColorStop(p, color)
    c.fillStyle = pared
    c.fillRect(0, 0, w, h)
    c.fillStyle = 'rgba(70,34,18,.75)'
    c.fillRect(0, h - 58, w, 58)
    c.fillRect(176, 150, 60, h)
    c.fillStyle = '#3d2417'
    c.fillRect(148, 0, 4, 62)
    c.beginPath()
    c.moveTo(150, 52)
    c.lineTo(178, 88)
    c.lineTo(122, 88)
    c.fill()
    for (const [x0, s] of [[0, 1], [w, -1]]) {
      for (let i = 0; i < 5; i++) {
        const x = x0 + s * i * 13
        const d = c.createLinearGradient(x, 0, x + s * 15, 0)
        d.addColorStop(0, 'rgba(255,246,228,.95)')
        d.addColorStop(1, 'rgba(206,158,108,.85)')
        c.fillStyle = d
        c.beginPath()
        c.moveTo(x, 0)
        c.lineTo(x + s * 15, 0)
        c.quadraticCurveTo(x + s * 16, h * 0.5, x + s * (9 - i), h)
        c.lineTo(x - s * i, h)
        c.fill()
      }
    }
    c.strokeStyle = '#2c4b2a'
    c.lineWidth = 5
    for (const a of [-1.1, -0.6, -0.15, 0.3, 0.75]) {
      c.beginPath()
      c.moveTo(112, h - 30)
      c.quadraticCurveTo(112 + a * 22, h - 80, 112 + a * 48, h - 92 + Math.abs(a) * 22)
      c.stroke()
    }
  })
}

export function crearMateriales() {
  const interior = crearInterior()
  const mats = {
    teja: acabado('barro', '#c9603c'), tejaOscura: acabado('barro', '#a44a30'), tejaClara: acabado('barro', '#dc7f55'), madera: acabado('madera', '#8a5232', { roughness: 0.7 }), puerta: acabado('madera', '#7c3a26', { roughness: 0.6 }),
    marco: acabado('muro', '#f3ede0'), luz: material('#3a2416', { map: interior, emissive: '#ffffff', emissiveMap: interior, emissiveIntensity: 0.85, roughness: 0.25 }), tienda: material('#ffcf7a', { emissive: '#ff9a2e', emissiveIntensity: 1.1 }),
    hierro: material('#171c28', { metalness: 0.7, roughness: 0.45 }), laton: material('#c9a25a', { metalness: 1, roughness: 0.3 }),
    polen: material('#ffd25a', { roughness: 0.9 }), foco: material('#fff3d6', { emissive: '#ffd58a', emissiveIntensity: 3 }), banqueta: acabado('concreto', '#b9b4b0'), hoja: acabado('hoja', '#3f7d43', { side: DoubleSide, roughness: 0.7 }),
    hojaClara: acabado('hoja', '#6fa84f', { side: DoubleSide, roughness: 0.7 }), sombraHoja: material('#1f4428', { roughness: 1 }), barro: acabado('barro', '#bb6440'), flor: material('#e0457e', { roughness: 0.8, side: DoubleSide }), blanco: acabado('tela', '#ffffff'),
  }
  for (const [nombre, color] of Object.entries(MUROS)) mats[nombre] = acabado('muro', color)
  return mats
}

/**
 * Follaje: un centro oscuro y hojas sueltas alrededor, con la luz de una copa redonda.
 * @param radio de la copa. @param tam largo de cada hoja
 */
export function ponerFollaje(g, mats, azar, [x, y, z], radio, { hojas = 260, tam: base = 0.13, aplasta = 0.85, sombra = true } = {}) {
  // En teléfono, la mitad de las hojas y más grandes: la copa se ve igual con menos triángulos.
  // Se sacan los mismos números al azar, para que lo demás de la calle quede en su lugar.
  const tam = PANTALLA_CHICA ? base * 1.38 : base
  pieza(g, new IcosahedronGeometry(radio * 0.78, 2), mats.sombraHoja, [x, y, z]).scale.y = aplasta
  const grupos = [[], []]
  for (let i = 0; i < hojas; i++) {
    const [h, a] = [azar() * 2 - 1, azar() * Math.PI * 2]
    const s = Math.sqrt(1 - h * h)
    const n = new Vector3(Math.cos(a) * s, h, Math.sin(a) * s)
    grupos[n.y + azar() * 0.7 > 0.55 ? 1 : 0].push([n, radio * (0.74 + azar() * 0.34)])
  }
  for (const [i, lista] of grupos.entries()) {
    if (lista.length === 0) continue
    const [pos, nor, uv] = [[], [], []]
    for (const [j, [n, r]] of lista.entries()) {
      const c = n.clone().multiplyScalar(r)
      c.y *= aplasta
      const largo = new Vector3(azar() - 0.5, azar() - 0.75, azar() - 0.5).normalize().multiplyScalar(tam * (0.7 + azar() * 0.6))
      const lado = new Vector3().crossVectors(largo, n).normalize().multiplyScalar(tam * 0.26)
      const v = [largo.clone().negate(), lado, largo, lado.clone().negate()].map((d, k) => d.clone().add(c).addScaledVector(n, k % 2 ? tam * 0.12 : 0))
      const fuera = PANTALLA_CHICA && j % 2
      for (const k of [0, 1, 2, 0, 2, 3]) {
        const u = [azar(), azar()]
        if (fuera) continue
        pos.push(v[k].x, v[k].y, v[k].z)
        nor.push(n.x, n.y, n.z)
        uv.push(...u)
      }
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
    geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
    geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    pieza(g, geo, i ? mats.hojaClara : mats.hoja, [x, y, z]).castShadow = sombra
  }
}

const barrote = (g, mats, x, y, largo, acostado = false) =>
  pieza(g, new CylinderGeometry(0.0135, 0.0135, largo, 8), mats.hierro, [x, y, FRENTE + 0.13], [0, 0, acostado ? Math.PI / 2 : 0])

export function ponerVentana(g, mats, x, y, ancho = 0.8, alto = 0.95) {
  for (const s of [1, -1]) {
    pieza(g, new BoxGeometry(0.1, alto + 0.2, 0.13), mats.marco, [x + (s * (ancho + 0.1)) / 2, y, FRENTE + 0.045])
    pieza(g, new BoxGeometry(ancho + 0.2, 0.1, 0.13), mats.marco, [x, y + (s * (alto + 0.1)) / 2, FRENTE + 0.045])
  }
  pieza(g, new PlaneGeometry(ancho, alto), mats.luz, [x, y, FRENTE + 0.012]).castShadow = false
  pieza(g, new BoxGeometry(0.035, alto, 0.03), mats.madera, [x, y, FRENTE + 0.03])
  pieza(g, new BoxGeometry(ancho, 0.035, 0.03), mats.madera, [x, y + alto * 0.18, FRENTE + 0.03])
  const n = Math.max(4, Math.round(ancho / 0.15))
  for (let i = 0; i <= n; i++) barrote(g, mats, x - ancho / 2 + (ancho * i) / n, y, alto + 0.06)
  for (const dy of [-0.3, 0.3]) barrote(g, mats, x, y + alto * dy, ancho + 0.08, true)
  pieza(g, new BoxGeometry(ancho + 0.34, 0.08, 0.26), mats.marco, [x, y - alto / 2 - 0.12, FRENTE + 0.1])
}

export function ponerPuerta(g, mats, x) {
  for (const s of [1, -1]) pieza(g, new BoxGeometry(0.12, 2.12, 0.14), mats.marco, [x + s * 0.52, 1.18, FRENTE + 0.05])
  pieza(g, new BoxGeometry(1.2, 0.14, 0.16), mats.marco, [x, 2.2, FRENTE + 0.06])
  pieza(g, new BoxGeometry(1.1, 0.1, 0.3), mats.banqueta, [x, 0.14, FRENTE + 0.14])
  for (const s of [1, -1]) {
    pieza(g, new BoxGeometry(0.452, 1.98, 0.05), mats.puerta, [x + s * 0.23, 1.14, FRENTE + 0.02])
    for (const [dy, alto] of [[0.56, 0.6], [1.18, 0.4], [1.74, 0.5]]) {
      pieza(g, new BoxGeometry(0.3, alto, 0.02), mats.madera, [x + s * 0.23, dy, FRENTE + 0.048])
      pieza(g, new BoxGeometry(0.22, alto - 0.08, 0.022), mats.puerta, [x + s * 0.23, dy, FRENTE + 0.058])
    }
    pieza(g, new SphereGeometry(0.026, 12, 10), mats.laton, [x + s * 0.05, 1.14, FRENTE + 0.08])
  }
}

/** Techo inclinado hacia la calle, con una hilera de medias cañas por teja. */
export function ponerTejas(g, mats, { x, a, h }) {
  const caida = 0.42
  const largo = 1.7
  const n = Math.round(a / 0.21)
  const paso = (a + 0.24) / n
  const z = FRENTE - largo * 0.36
  const tonos = [mats.teja, mats.teja, mats.tejaOscura, mats.teja, mats.tejaClara, mats.tejaOscura]
  pieza(g, new BoxGeometry(a + 0.2, 0.07, largo), mats.tejaOscura, [x + a / 2, h + 0.3, z], [caida, 0, 0])
  for (let i = 0; i < n; i++) {
    for (let fila = 0; fila < 3; fila++) {
      const d = (fila - 1) * 0.55
      const cano = new CylinderGeometry(0.084, 0.102, 0.62, 10, 1, true, Math.PI / 2, Math.PI)
      pieza(g, cano.rotateX(Math.PI / 2), tonos[(i * 7 + fila * 5 + (i * fila) % 3) % 6], [x - 0.12 + paso * (i + 0.5) + Math.sin(i * 5.3 + fila * 2) * 0.008, h + 0.36 - Math.sin(caida) * d - fila * 0.012, z + Math.cos(caida) * d], [caida, Math.sin(i * 3.7 + fila) * 0.035, 0])
    }
  }
  // Caballete
  for (let i = 0; i < Math.round(a / 0.5); i++) pieza(g, new CylinderGeometry(0.11, 0.125, 0.54, 12).rotateZ(Math.PI / 2), tonos[(i * 5) % 6], [x + 0.25 + i * 0.5, h + 0.36 + Math.sin(caida) * 0.86, z - Math.cos(caida) * 0.84])
}

function crearLetrero(texto, fondo) {
  return new MeshBasicMaterial({
    map: textura(1024, 192, (c, w, alto) => {
      c.fillStyle = fondo
      c.fillRect(0, 0, w, alto)
      c.fillStyle = '#fff'
      c.font = '800 118px "Outfit Variable", sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(texto, w / 2, alto / 2 + 8)
    }),
    color: '#d8dce8',
  })
}

function ponerToldo(g, mats, x, ancho, color) {
  const franjas = Math.round(ancho / 0.28)
  const tela = acabado('tela', color, { roughness: 0.9 })
  for (let i = 0; i < franjas; i++) {
    const px = x - ancho / 2 + (ancho / franjas) * (i + 0.5)
    const mat = i % 2 ? mats.blanco : tela
    pieza(g, new BoxGeometry(ancho / franjas, 0.035, 0.95), mat, [px, 2.02, FRENTE + 0.44], [0.4, 0, 0])
    pieza(g, new BoxGeometry(ancho / franjas, 0.16, 0.03), mat, [px, 1.77, FRENTE + 0.88])
  }
}

export function ponerCasa(g, mats, casa) {
  const { x, a, h, muro, zocalo, techo, letrero, toldo } = casa
  const centro = x + a / 2
  pieza(g, new BoxGeometry(a - 0.03, h, 3), mats[muro], [centro, h / 2 + 0.12, FRENTE - 1.5])
  pieza(g, new BoxGeometry(a - 0.01, 0.62, 0.06), acabado('muro', zocalo), [centro, 0.43, FRENTE + 0.01])
  if (techo === 'teja') ponerTejas(g, mats, casa)
  else {
    pieza(g, new BoxGeometry(a + 0.06, 0.16, 3.1), mats.marco, [centro, h + 0.18, FRENTE - 1.47])
    ponerVentana(g, mats, centro, h - 0.62, 1.1, 0.5)
  }
  if (letrero) {
    const frente = pieza(g, new PlaneGeometry(2.1, 0.4), crearLetrero(letrero, toldo), [x + 1.4, 2.4, FRENTE + 0.06])
    frente.castShadow = false
    pieza(g, new BoxGeometry(1.9, 1.5, 0.06), mats.tienda, [x + 1.4, 1.1, FRENTE + 0.02])
    for (let i = 0; i < 3; i++) pieza(g, new BoxGeometry(1.9, 0.05, 0.22), mats.madera, [x + 1.4, 0.62 + i * 0.42, FRENTE + 0.1])
    const colores = [mats.teja, mats.azul, mats.ocre, mats.hoja, mats.blanco]
    for (let i = 0; i < 21; i++) pieza(g, new CylinderGeometry(0.075, 0.075, 0.2 + (i % 3) * 0.04, 10), colores[(i * 3) % 5], [x + 0.6 + (i % 7) * 0.265, 0.77 + Math.floor(i / 7) * 0.42, FRENTE + 0.13])
    ponerToldo(g, mats, x + 1.4, 2.2, toldo)
    ponerPuerta(g, mats, x + a - 0.75)
  } else {
    ponerPuerta(g, mats, x + a * 0.27)
    ponerVentana(g, mats, x + a * 0.7, 1.45)
    if (a > 5) ponerVentana(g, mats, x + a * 0.9 - 0.1, 1.45, 0.55)
  }
}

export function ponerMaceta(g, mats, azar, x) {
  const z = FRENTE + 0.35
  pieza(g, new CylinderGeometry(0.19, 0.13, 0.3, 24), mats.barro, [x, 0.27, z])
  pieza(g, new CylinderGeometry(0.212, 0.205, 0.07, 24), mats.barro, [x, 0.42, z])
  ponerFollaje(g, mats, azar, [x, 0.66, z], 0.25, { hojas: 130, tam: 0.11 })
  for (let i = 0; i < 9; i++) {
    const a = azar() * Math.PI * 2
    const [lugar, r] = [[x + Math.cos(a) * 0.2, 0.66 + azar() * 0.2, z + Math.abs(Math.sin(a)) * 0.2], 0.026 + azar() * 0.012]
    for (let k = 0; k < 5; k++) pieza(g, new SphereGeometry(r, 6, 4), mats.flor, [lugar[0] + Math.cos(k * 1.257) * r, lugar[1] + Math.sin(k * 1.257) * r, lugar[2]]).scale.z = 0.5
    pieza(g, new SphereGeometry(r * 0.6, 6, 5), mats.polen, [lugar[0], lugar[1], lugar[2] + r * 0.5])
  }
}

export function ponerFarol(g, mats, x) {
  const z = -1.85
  pieza(g, new CylinderGeometry(0.035, 0.052, 2.9, 14), mats.hierro, [x, 1.65, z])
  for (const [r0, r1, h, y] of [[0.1, 0.14, 0.16, 0.2], [0.06, 0.1, 0.16, 0.36], [0.065, 0.065, 0.04, 1.1], [0.07, 0.045, 0.1, 3.06], [0.12, 0.07, 0.04, 3.13]]) pieza(g, new CylinderGeometry(r0, r1, h, 18), mats.hierro, [x, y, z])
  pieza(g, new CylinderGeometry(0.13, 0.085, 0.3, 6), mats.foco, [x, 3.3, z])
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    pieza(g, new CylinderGeometry(0.008, 0.008, 0.31, 6), mats.hierro, [x + Math.sin(a) * 0.112, 3.3, z + Math.cos(a) * 0.112], [Math.cos(a) * 0.15, 0, -Math.sin(a) * 0.15])
  }
  pieza(g, new CylinderGeometry(0.03, 0.18, 0.13, 6), mats.hierro, [x, 3.51, z])
  pieza(g, new SphereGeometry(0.03, 12, 10), mats.hierro, [x, 3.6, z])
}

const viento = { value: 0 }
/** Mueve todo el papel picado. @param t segundos */
export const soplar = (t) => { viento.value = t }

/** Hoja calada: orilla en ondas, flor al centro y rombos. */
function crearCalado() {
  return textura(128, 160, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    c.fillStyle = '#fff'
    c.fillRect(0, 0, w, h - 16)
    for (let i = 0; i < 4; i++) {
      c.beginPath()
      c.arc(16 + i * 32, h - 17, 15.5, 0, 7)
      c.fill()
    }
    c.globalCompositeOperation = 'destination-out'
    const hueco = (x, y, rx, ry, g = 0) => {
      c.beginPath()
      c.ellipse(x, y, rx, ry, g, 0, 7)
      c.fill()
    }
    for (let i = 0; i < 8; i++) hueco(64 + Math.cos(i * 0.785) * 23, 70 + Math.sin(i * 0.785) * 23, 12, 5.5, i * 0.785)
    for (const x of [18, 110]) for (const y of [32, 70, 108]) hueco(x, y, 6, 10)
    for (const x of [40, 64, 88]) for (const y of [24, 117]) hueco(x, y, 7, 5)
    for (let i = 0; i < 4; i++) hueco(16 + i * 32, h - 20, 5, 5)
  })
}

export function crearPapelPicado() {
  const colores = ['#0785f9', '#f7f7f4', '#f2477f', '#ffb92e', '#1fb592']
  const calado = crearCalado()
  const hilos = LARGO / 3
  const alturaHilo = (p) => 3.64 - Math.sin(p * Math.PI) * 0.5
  const tiras = colores.map((color, k) => {
    const [puntos, uv] = [[], []]
    for (let hilo = 0; hilo < 3; hilo++) {
      for (let i = k; i < 25; i += colores.length) {
        const x = hilo * hilos + ((i + 0.5) / 25) * hilos
        const [a, alto, filas] = [0.145, 0.38, 4]
        const y = (u) => alturaHilo((i + 0.5 + (u * a) / (hilos / 25)) / 25)
        for (let f = 0; f < filas; f++) {
          const [v0, v1] = [f / filas, (f + 1) / filas]
          for (const [u, v] of [[-1, v0], [-1, v1], [1, v0], [1, v0], [-1, v1], [1, v1]]) {
            puntos.push(x + u * a, y(u) - v * alto, 0)
            uv.push((u + 1) / 2, 1 - v)
          }
        }
      }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(puntos, 3))
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    g.computeVertexNormals()
    // Papel de china: deja pasar algo de luz.
    const mat = material(color, { side: DoubleSide, roughness: 0.9, map: calado, alphaTest: 0.5, emissive: color, emissiveIntensity: 0.14 })
    mat.onBeforeCompile = (s) => {
      s.uniforms.viento = viento
      s.vertexShader = `uniform float viento;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
        float suelto = 1.0 - uv.y;
        float rafaga = sin(viento * 2.1 + position.x * 1.7) * 0.6 + sin(viento * 3.7 + position.x * 4.3) * 0.25 + 0.25;
        transformed.z += suelto * suelto * rafaga * 0.2;
        transformed.y += suelto * abs(rafaga) * 0.035;`)
    }
    const m = new Mesh(g, mat)
    m.castShadow = true
    m.position.z = -1.85
    return m
  })
  const cuerda = new Mesh(
    new TubeGeometry(new CatmullRomCurve3(Array.from({ length: 49 }, (_, i) => new Vector3((i / 48) * LARGO, alturaHilo((i % 16) / 16), 0))), 144, 0.008, 5),
    material('#e8e2d4', { roughness: 1 }),
  )
  cuerda.position.z = -1.85
  return [...tiras, cuerda]
}

/** Piedras de río gastadas. @returns { map, bumpMap, roughnessMap } */
export function crearEmpedrado(repetir) {
  const capa = (modo) => {
    const t = textura(1024, 1024, (c, w) => {
      const azar = crearAzar(77)
      c.fillStyle = { color: '#3d3a3c', altura: '#000', brillo: '#fff' }[modo]
      c.fillRect(0, 0, w, w)
      const filas = 14
      for (let f = 0; f < filas; f++) {
        for (let i = -1; i < 9; i++) {
          const [tono, tibio, gira, bajo] = [azar(), azar(), azar() - 0.5, azar()]
          const [ancho, alto] = [(w / 8) * (0.83 + azar() * 0.1), (w / filas) * (0.8 + azar() * 0.1)]
          const x = (i + 0.5 + (f % 2) * 0.5) * (w / 8) + gira * 6
          const y = (f + 0.5) * (w / filas) + (azar() - 0.5) * 6
          c.save()
          c.translate(x, y)
          c.rotate(gira * 0.09)
          const d = c.createRadialGradient(-ancho * 0.08, -alto * 0.1, alto * 0.1, 0, 0, ancho * 0.62)
          if (modo === 'color') {
            const l = 96 + tono * 52
            d.addColorStop(0, `rgb(${l + 12 + tibio * 16} ${l + 8 + tibio * 6} ${l + 8})`)
            d.addColorStop(1, `rgb(${l * 0.66 + tibio * 10} ${l * 0.64} ${l * 0.68})`)
          } else {
            const g = modo === 'altura' ? [215 + bajo * 40, 70 + bajo * 60] : [96 + tono * 60, 210]
            d.addColorStop(0, `rgb(${g[0]} ${g[0]} ${g[0]})`)
            d.addColorStop(1, `rgb(${g[1]} ${g[1]} ${g[1]})`)
          }
          c.fillStyle = d
          c.beginPath()
          c.roundRect(-ancho / 2, -alto / 2, ancho, alto, alto * (0.28 + tibio * 0.16))
          c.fill()
          c.restore()
        }
      }
      if (modo !== 'color') return
      for (let i = 0; i < 2600; i++) { // grano y tierra
        c.fillStyle = azar() > 0.5 ? `rgba(255 240 220 / ${azar() * 0.09})` : `rgba(20 16 20 / ${azar() * 0.16})`
        c.fillRect(azar() * w, azar() * w, 1 + azar() * 5, 1 + azar() * 4)
      }
    }, repetir)
    if (modo !== 'color') t.colorSpace = NoColorSpace
    t.anisotropy = 8
    return t
  }
  return { map: capa('color'), bumpMap: capa('altura'), roughnessMap: capa('brillo') }
}

function crearPiso() {
  const piedra = crearEmpedrado([45, 2.9])
  const calle = new Mesh(new PlaneGeometry(LARGO * 3, 7.2), material('#ffffff', { ...piedra, bumpScale: 7, roughness: 0.95 }))
  calle.rotation.x = -Math.PI / 2
  calle.position.z = 1.9
  calle.receiveShadow = true
  return { calle, piedra: Object.values(piedra) }
}

/** Cerros al fondo, más claros entre más lejos. */
function crearCerros() {
  const cerros = new Group()
  for (const [z, alto, color, semilla] of [[-34, 11, '#a3b9dc', 11], [-26, 7.6, '#7c97bd', 29], [-19, 4.9, '#5a7a8c', 53]]) {
    const azar = crearAzar(semilla)
    const f = new Shape()
    f.moveTo(-70, -2)
    f.lineTo(-70, alto * 0.5)
    for (let x = -70; x < 70; x += 10) f.bezierCurveTo(x + 3, alto * (0.55 + azar() * 0.5), x + 6, alto * (0.5 + azar() * 0.55), x + 10, alto * (0.45 + azar() * 0.3))
    f.lineTo(70, -2)
    const m = new Mesh(new ShapeGeometry(f, 10), new MeshBasicMaterial({ color, fog: false }))
    m.position.z = z
    cerros.add(m)
  }
  return cerros
}

export function crearCalle() {
  const azar = crearAzar(5)
  const mats = crearMateriales()
  const modelo = new Group()
  pieza(modelo, new BoxGeometry(LARGO, 0.24, 1.35), mats.banqueta, [LARGO / 2, 0, -2.3])
  for (const casa of CASAS) ponerCasa(modelo, mats, casa)
  for (const x of [3.3, 5.6, 11.9, 17.5, 22.1]) ponerMaceta(modelo, mats, azar, x)
  for (let i = 0; i < 3; i++) ponerFarol(modelo, mats, (i * LARGO) / 3)
  for (const x of [2.6, 13.5, 21]) {
    for (let i = 0; i < 9; i++) {
      const [vuelta, d] = [azar() * Math.PI * 2, Math.sqrt(azar())]
      ponerFollaje(modelo, mats, azar, [x + Math.cos(vuelta) * d * 1.35, 4.05 + Math.sin(vuelta) * d * 0.8, FRENTE - 4 + azar() * 1.2], 0.55 + azar() * 0.25, { hojas: 560, tam: 0.105, sombra: false })
    }
  }
  const tramos = new Group()
  const partes = juntar(modelo)
  const papeles = crearPapelPicado()
  for (const n of COPIAS) {
    const copia = new Group()
    for (const { geometria, mat, sombra } of partes) {
      const m = new Mesh(geometria, mat)
      m.castShadow = sombra
      m.receiveShadow = true
      copia.add(m)
    }
    for (const p of papeles) copia.add(p.clone())
    for (let i = 0; i < 3; i++) {
      const halo = crearHalo(1.9, 0.6)
      halo.position.set((i * LARGO) / 3, 3.3, -1.7)
      copia.add(halo)
    }
    copia.position.x = n * LARGO
    tramos.add(copia)
  }
  const { calle, piedra } = crearPiso()
  const cerros = crearCerros()
  const grupo = new Group()
  grupo.add(tramos, calle, cerros)
  return {
    grupo,
    /** @param t segundos. @param distancia metros recorridos */
    mover(t, distancia) {
      soplar(t)
      tramos.position.x = -(distancia % LARGO)
      for (const t of piedra) t.offset.x = (distancia / ((LARGO * 3) / 45)) % 1
      cerros.position.x = Math.sin(distancia * 0.004) * 6
    },
  }
}
