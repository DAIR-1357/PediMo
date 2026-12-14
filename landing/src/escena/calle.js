// Calle de pueblo que se repite: casas encaladas con techo de teja, faroles y papel picado.
import {
  BoxGeometry, BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial,
  PlaneGeometry, Shape, ShapeGeometry, SphereGeometry,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { crearAzar, material, pieza, textura } from './comun.js'

export const LARGO = 25.2
const FRENTE = -2.9 // donde empiezan las casas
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

function crearMateriales() {
  const mats = {
    teja: material('#b9583a', { roughness: 0.95 }), tejaOscura: material('#9b4530', { roughness: 0.95 }), madera: material('#6b3f28'),
    marco: material('#f7f3ea'), luz: material('#ffcf7a', { emissive: '#ff9a2e', emissiveIntensity: 1.9 }), hierro: material('#131a2b', { metalness: 0.5, roughness: 0.5 }),
    foco: material('#fff3d6', { emissive: '#ffd58a', emissiveIntensity: 3 }), banqueta: material('#b4b2b8', { roughness: 0.95 }), hoja: material('#3c7d4d', { roughness: 0.95 }),
    hojaClara: material('#58a05f', { roughness: 0.95 }), barro: material('#b0583a'), flor: material('#e0457e', { roughness: 0.9 }), blanco: material('#ffffff'),
  }
  for (const [nombre, color] of Object.entries(MUROS)) mats[nombre] = material(color, { roughness: 0.96 })
  return mats
}

function ponerVentana(g, mats, x, y, ancho = 0.8, alto = 0.95) {
  pieza(g, new BoxGeometry(ancho + 0.2, alto + 0.2, 0.08), mats.marco, [x, y, FRENTE + 0.03])
  pieza(g, new BoxGeometry(ancho, alto, 0.06), mats.luz, [x, y, FRENTE + 0.06])
  for (let i = 0; i <= 4; i++) pieza(g, new BoxGeometry(0.025, alto, 0.03), mats.hierro, [x - ancho / 2 + (ancho * i) / 4, y, FRENTE + 0.12])
  pieza(g, new BoxGeometry(ancho, 0.025, 0.03), mats.hierro, [x, y, FRENTE + 0.12])
  pieza(g, new BoxGeometry(ancho + 0.3, 0.08, 0.22), mats.marco, [x, y - alto / 2 - 0.12, FRENTE + 0.1])
}

function ponerPuerta(g, mats, x) {
  pieza(g, new BoxGeometry(1.12, 2.1, 0.08), mats.marco, [x, 1.17, FRENTE + 0.03])
  pieza(g, new BoxGeometry(0.92, 1.98, 0.08), mats.madera, [x, 1.11, FRENTE + 0.06])
  for (const dy of [0.62, 1.5]) for (const dx of [-0.22, 0.22]) pieza(g, new BoxGeometry(0.32, 0.66, 0.04), mats.tejaOscura, [x + dx, dy, FRENTE + 0.1])
}

/** Techo inclinado hacia la calle, con una hilera de medias cañas por teja. */
function ponerTejas(g, mats, { x, a, h }) {
  const caida = 0.42
  const largo = 1.7
  const n = Math.round(a / 0.21)
  const paso = (a + 0.24) / n
  const z = FRENTE - largo * 0.36
  pieza(g, new BoxGeometry(a + 0.2, 0.07, largo), mats.tejaOscura, [x + a / 2, h + 0.3, z], [caida, 0, 0])
  for (let i = 0; i < n; i++) {
    for (let fila = 0; fila < 3; fila++) {
      const d = (fila - 1) * 0.55
      const cano = new CylinderGeometry(0.085, 0.1, 0.62, 8, 1, true, Math.PI / 2, Math.PI)
      pieza(g, cano.rotateX(Math.PI / 2), (i + fila) % 4 ? mats.teja : mats.tejaOscura, [x - 0.12 + paso * (i + 0.5), h + 0.36 - Math.sin(caida) * d - fila * 0.012, z + Math.cos(caida) * d], [caida, 0, 0])
    }
  }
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
  const tela = material(color, { roughness: 0.9 })
  for (let i = 0; i < franjas; i++) {
    const px = x - ancho / 2 + (ancho / franjas) * (i + 0.5)
    const mat = i % 2 ? mats.blanco : tela
    pieza(g, new BoxGeometry(ancho / franjas, 0.035, 0.95), mat, [px, 2.02, FRENTE + 0.44], [0.4, 0, 0])
    pieza(g, new BoxGeometry(ancho / franjas, 0.16, 0.03), mat, [px, 1.77, FRENTE + 0.88])
  }
}

function ponerCasa(g, mats, casa) {
  const { x, a, h, muro, zocalo, techo, letrero, toldo } = casa
  const centro = x + a / 2
  pieza(g, new BoxGeometry(a - 0.03, h, 3), mats[muro], [centro, h / 2 + 0.12, FRENTE - 1.5])
  pieza(g, new BoxGeometry(a - 0.01, 0.62, 0.06), material(zocalo), [centro, 0.43, FRENTE + 0.01])
  if (techo === 'teja') ponerTejas(g, mats, casa)
  else {
    pieza(g, new BoxGeometry(a + 0.06, 0.16, 3.1), mats.marco, [centro, h + 0.18, FRENTE - 1.47])
    ponerVentana(g, mats, centro, h - 0.62, 1.1, 0.5)
  }
  if (letrero) {
    const frente = pieza(g, new PlaneGeometry(2.1, 0.4), crearLetrero(letrero, toldo), [x + 1.4, 2.4, FRENTE + 0.06])
    frente.castShadow = false
    pieza(g, new BoxGeometry(1.9, 1.5, 0.06), mats.luz, [x + 1.4, 1.1, FRENTE + 0.02])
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

function ponerMaceta(g, mats, azar, x) {
  pieza(g, new CylinderGeometry(0.2, 0.14, 0.32, 14), mats.barro, [x, 0.28, FRENTE + 0.35])
  for (let i = 0; i < 6; i++) pieza(g, new IcosahedronGeometry(0.13 + azar() * 0.07, 1), i % 3 ? mats.hoja : mats.flor, [x + (azar() - 0.5) * 0.3, 0.55 + azar() * 0.24, FRENTE + 0.35 + (azar() - 0.5) * 0.22])
}

function ponerFarol(g, mats, x) {
  pieza(g, new CylinderGeometry(0.04, 0.06, 3.1, 10), mats.hierro, [x, 1.65, -1.85])
  pieza(g, new CylinderGeometry(0.1, 0.13, 0.3, 12), mats.hierro, [x, 0.26, -1.85])
  pieza(g, new SphereGeometry(0.15, 18, 14), mats.foco, [x, 3.28, -1.85])
  pieza(g, new CylinderGeometry(0.02, 0.2, 0.14, 14), mats.hierro, [x, 3.45, -1.85])
}

/** Junta las piezas que comparten material: de cientos de dibujos por cuadro a unos veinte. */
function juntar(grupo) {
  const porMaterial = new Map()
  grupo.updateMatrixWorld(true)
  grupo.traverse((m) => {
    if (!m.isMesh) return
    const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld)
    const clave = `${m.material.uuid}-${m.castShadow}`
    if (!porMaterial.has(clave)) porMaterial.set(clave, { mat: m.material, sombra: m.castShadow, partes: [] })
    porMaterial.get(clave).partes.push(g)
    m.geometry.dispose()
  })
  return [...porMaterial.values()].map(({ mat, sombra, partes }) => ({ geometria: mergeGeometries(partes), mat, sombra }))
}

function crearPapelPicado() {
  const colores = ['#0785f9', '#ffffff', '#ff5d8f', '#ffc53d', '#35c3a1']
  return colores.map((color, k) => {
    const puntos = []
    for (let hilo = 0; hilo < 3; hilo++) {
      const largo = LARGO / 3
      for (let i = k; i < 25; i += colores.length) {
        const p = (i + 0.5) / 25
        const x = hilo * largo + p * largo
        const y = 3.62 - Math.sin(p * Math.PI) * 0.5
        const [a, b] = [0.14, 0.34]
        puntos.push(x - a, y, 0, x - a, y - b, 0, x + a, y, 0, x + a, y, 0, x - a, y - b, 0, x + a, y - b, 0, x - a, y - b, 0, x, y - b - 0.1, 0, x + a, y - b, 0)
      }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(puntos, 3))
    g.computeVertexNormals()
    const m = new Mesh(g, material(color, { side: DoubleSide, roughness: 1, emissive: color, emissiveIntensity: 0.16 }))
    m.position.z = -1.85
    return m
  })
}

function crearPiso() {
  const empedrado = textura(512, 512, (c, w) => {
    const azar = crearAzar(77)
    c.fillStyle = '#333a4d'
    c.fillRect(0, 0, w, w)
    for (let fila = 0; fila < 12; fila++) {
      for (let i = -1; i < 9; i++) {
        const tono = 88 + azar() * 46
        c.fillStyle = `rgb(${tono} ${tono + 6} ${tono + 24})`
        c.beginPath()
        c.roundRect(i * 64 + (fila % 2) * 32 + 3, fila * 42.67 + 3, 57 + azar() * 3, 36, 11)
        c.fill()
      }
    }
  }, [42, 4])
  const calle = new Mesh(new PlaneGeometry(LARGO * 3, 7.2), material('#ffffff', { map: empedrado, bumpMap: empedrado, bumpScale: 1.6, roughness: 0.7 }))
  calle.rotation.x = -Math.PI / 2
  calle.position.z = 1.9
  calle.receiveShadow = true
  return { calle, empedrado }
}

/** Cerros al fondo, más claros entre más lejos. */
function crearCerros() {
  const cerros = new Group()
  for (const [z, alto, color, semilla] of [[-34, 11, '#3d7fd0', 11], [-26, 7.6, '#2460ae', 29], [-19, 4.9, '#17488d', 53]]) {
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
    for (let i = 0; i < 46; i++) {
      const [vuelta, r] = [azar() * Math.PI * 2, Math.sqrt(azar())]
      pieza(modelo, new IcosahedronGeometry(0.24 + azar() * 0.22, 2), i % 3 ? mats.hoja : mats.hojaClara, [x + Math.cos(vuelta) * r * 1.5, 3.95 + Math.sin(vuelta) * r * 0.95, FRENTE - 4 + azar() * 0.9])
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
    copia.position.x = n * LARGO
    tramos.add(copia)
  }
  const { calle, empedrado } = crearPiso()
  const cerros = crearCerros()
  const grupo = new Group()
  grupo.add(tramos, calle, cerros)
  return {
    grupo,
    mover(distancia) {
      tramos.position.x = -(distancia % LARGO)
      empedrado.offset.x = (distancia / ((LARGO * 3) / 42)) % 1
      cerros.position.x = Math.sin(distancia * 0.004) * 6
    },
  }
}
