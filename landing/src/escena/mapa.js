// Portada: Atliaca de noche, vista desde arriba. Cada pedido sale de un negocio como una ruta de luz y llega a una casa.
// Lo que se repite (casas, ventanas, árboles, faroles) va en una sola malla por tipo, y nada del pueblo se mueve:
// así se dibuja con pocas llamadas y su sombra se calcula una vez.
import {
  AdditiveBlending, BoxGeometry, BufferGeometry, CapsuleGeometry, Color, ConeGeometry, CurvePath, CylinderGeometry, DoubleSide, ExtrudeGeometry,
  Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, LineCurve3, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  PlaneGeometry, Points, PointsMaterial, QuadraticBezierCurve3, RingGeometry, ShaderMaterial, Shape, SphereGeometry, Sprite, SpriteMaterial,
  UniformsLib, UniformsUtils, Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { COLOR, crearAzar, crearHalo, detalle, juntarEn, PANTALLA_CHICA, pieza, textura } from './comun.js'
import { fase, limitar, mezclar, rebote, suave } from './ritmo.js'

const N = 7 // cuadras por lado
const CUADRA = 5.2
const CALLE = 1.7
const PASO = CUADRA + CALLE
const MITAD = (N * PASO) / 2
const ORILLA = 6 // campo alrededor del pueblo dentro de la textura del suelo
const TAMANO = MITAD * 2 + ORILLA * 2
const PLAZA = '3,3'
const IGLESIA = '3,2'
const VELOCIDAD = 3.4 // metros por segundo
const [SALIDA, LLEGADA] = [0.8, 2.4] // segundos antes de arrancar y después de entregar
const RUTAS = 16
const TURNOS = PANTALLA_CHICA ? 5 : 6 // pedidos en camino a la vez

const linea = (k) => (k - N / 2) * PASO // calle número k, de 0 a N
const centro = (i) => linea(i) + PASO / 2 // centro de la cuadra i

const MUROS = ['#efe6d6', '#e9c9a3', '#d98e6b', '#e8c46c', '#8fb8dc', '#e6a3a7', '#a8cfa4', '#f2efe8', '#c96f5a', '#7aa0c9', '#f0d7a6']
const AZOTEAS = ['#c9c2b6', '#bab2a5', '#d8d1c5', '#a99f92', '#b25b44', '#b8614a']
const TEJAS = ['#b4562f', '#c0683d', '#a24a2c']
const LUZ_VENTANA = ['#ffcf85', '#ffbe6a', '#fff0c8', '#ffd9a0']

/** Casas en las orillas de cada cuadra, con la fachada hacia la calle. */
function crearCasas(azar) {
  const casas = []
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const clave = `${i},${j}`
      if (clave === PLAZA) continue
      const [cx, cz] = [centro(i), centro(j)]
      for (const lado of clave === IGLESIA ? ['norte'] : ['norte', 'sur', 'oeste', 'este']) {
        const vertical = lado === 'norte' || lado === 'sur'
        const signo = lado === 'norte' || lado === 'oeste' ? -1 : 1
        const n = vertical ? [0, signo] : [signo, 0]
        const u = vertical ? [1, 0] : [0, 1]
        // La calle de enfrente, entre dos esquinas
        const extremos = vertical
          ? [[linea(i), linea(j + (signo > 0))], [linea(i + 1), linea(j + (signo > 0))]]
          : [[linea(i + (signo > 0)), linea(j)], [linea(i + (signo > 0)), linea(j + 1)]]
        const largo = vertical ? CUADRA : CUADRA - 4
        let pos = -largo / 2
        while (pos < largo / 2 - 0.8) {
          const w = Math.min(largo / 2 - pos, 1.1 + azar() * 0.9)
          const d = 1.5 + azar() * 0.5
          const h = 0.8 + azar() * 0.9 + (azar() < 0.08 ? 0.6 : 0)
          const vacio = azar() < 0.1
          const mitad = pos + w / 2
          pos += w
          if (vacio || w < 0.7) continue
          const frente = [cx + n[0] * (CUADRA / 2) + u[0] * mitad, cz + n[1] * (CUADRA / 2) + u[1] * mitad]
          casas.push({
            w, d, h, n, u, frente, extremos,
            x: frente[0] - (n[0] * d) / 2, z: frente[1] - (n[1] * d) / 2,
            calle: [frente[0] + (n[0] * CALLE) / 2, frente[1] + (n[1] * CALLE) / 2],
            giro: Math.atan2(n[0], n[1]),
            dados: [azar(), azar(), azar(), azar(), azar()],
          })
        }
      }
    }
  }
  return casas
}

/** Malla de muchas copias. @param lista de [posición, giro, escala, color?] */
function copias(geometria, mat, lista, { sombra = true } = {}) {
  const m = new InstancedMesh(geometria, mat, Math.max(1, lista.length))
  m.count = lista.length
  const uno = new Object3D()
  for (const [k, [lugar, giro, escala, color]] of lista.entries()) {
    uno.position.set(...lugar)
    uno.rotation.set(0, giro, 0)
    uno.scale.set(...escala)
    uno.updateMatrix()
    m.setMatrixAt(k, uno.matrix)
    if (color) m.setColorAt(k, new Color(color))
  }
  m.castShadow = sombra
  m.receiveShadow = true
  return m
}

/** Techo de dos aguas que mide 1 por lado, con la cumbrera a lo largo de x. */
function crearDosAguas() {
  const corte = new Shape().moveTo(-0.5, 0).lineTo(0.5, 0).lineTo(0, 1).lineTo(-0.5, 0)
  return new ExtrudeGeometry(corte, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5).rotateY(Math.PI / 2)
}

function ponerCasas(grupo, casas, negocios, azar) {
  const [cuerpos, zocalos, azoteas, tejas, tinacos, ventanas, puertas, toldos] = [[], [], [], [], [], [], [], []]
  for (const c of casas) {
    const [tono, techo, tinaco, puerta, ventana] = c.dados
    const negocio = negocios.includes(c)
    const muro = MUROS[Math.floor(tono * MUROS.length)]
    cuerpos.push([[c.x, c.h / 2, c.z], c.giro, [c.w, c.h, c.d], muro])
    zocalos.push([[c.x, 0.09, c.z], c.giro, [c.w + 0.02, 0.18, c.d + 0.02], new Color(muro).multiplyScalar(0.55)])
    if (techo < 0.27) tejas.push([[c.x, c.h, c.z], c.giro, [c.w + 0.12, 0.42, c.d + 0.12], TEJAS[Math.floor(techo * 11) % 3]])
    else {
      azoteas.push([[c.x, c.h + 0.035, c.z], c.giro, [c.w + 0.05, 0.07, c.d + 0.05], AZOTEAS[Math.floor(techo * 37) % AZOTEAS.length]])
      if (tinaco < 0.42) {
        const lado = tinaco < 0.21 ? 0.25 : -0.25
        tinacos.push([[c.x + c.u[0] * c.w * lado - c.n[0] * c.d * 0.2, c.h + 0.2, c.z + c.u[1] * c.w * lado - c.n[1] * c.d * 0.2], 0, [1, 1, 1]])
      }
    }
    // Fachada: una puerta y ventanas, encendidas o no
    const huecos = Math.max(2, Math.floor(c.w / 0.55))
    const lugar = (k, y, fuera = 0.012) => [
      c.frente[0] + c.u[0] * ((k + 0.5) / huecos - 0.5) * (c.w - 0.3) + c.n[0] * fuera, y,
      c.frente[1] + c.u[1] * ((k + 0.5) / huecos - 0.5) * (c.w - 0.3) + c.n[1] * fuera,
    ]
    const conPuerta = puerta < 0.5 ? 0 : huecos - 1
    const prendida = () => negocio || azar() < 0.6
    for (let k = 0; k < huecos; k++) {
      if (k === conPuerta) puertas.push([lugar(k, 0.24), c.giro, [1, 1, 1], negocio ? '#ffd28a' : '#3d2a1f'])
      else ventanas.push([lugar(k, 0.44), c.giro, [1, 1, 1], prendida() ? LUZ_VENTANA[Math.floor(ventana * 4)] : '#1b2234'])
      if (c.h > 1.3) ventanas.push([lugar(k, c.h - 0.42), c.giro, [1, 1, 1], prendida() ? LUZ_VENTANA[(k + Math.floor(ventana * 4)) % 4] : '#1b2234'])
    }
    if (negocio) toldos.push([lugar((huecos - 1) / 2, 0.74, 0.22), c.giro, [c.w * 0.86, 1, 1]])
  }
  const pared = new MeshStandardMaterial({ roughness: 0.88 })
  // Lo que brilla con luz propia se multiplica por encima de 1: la luz de las ventanas se ve encendida aun de noche.
  const vidrio = new MeshBasicMaterial({ color: new Color(2.4, 2.4, 2.4) })
  grupo.add(
    copias(new BoxGeometry(1, 1, 1), pared, cuerpos),
    copias(new BoxGeometry(1, 1, 1), pared, zocalos, { sombra: false }),
    copias(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ roughness: 0.95 }), azoteas),
    copias(crearDosAguas(), new MeshStandardMaterial({ roughness: 0.8 }), tejas),
    copias(new CylinderGeometry(0.14, 0.14, 0.26, 12), new MeshStandardMaterial({ color: '#1e2127', roughness: 0.55 }), tinacos),
    copias(new PlaneGeometry(0.22, 0.28), vidrio, ventanas, { sombra: false }),
    copias(new PlaneGeometry(0.26, 0.48), vidrio, puertas, { sombra: false }),
    copias(new BoxGeometry(1, 0.06, 0.44), new MeshStandardMaterial({ color: COLOR.electrico, emissive: COLOR.electrico, emissiveIntensity: 0.55 }), toldos, { sombra: false }),
  )
}

function ponerIglesia(grupo) {
  const g = new Group()
  const cal = new MeshStandardMaterial({ color: '#efe7d8', emissive: '#ffb46a', emissiveIntensity: 0.1, roughness: 0.85 })
  const cupula = new MeshStandardMaterial({ color: '#d9a441', roughness: 0.5, metalness: 0.2 })
  const oscuro = new MeshStandardMaterial({ color: '#3b2a22', roughness: 0.9 })
  const luz = new MeshBasicMaterial({ color: new Color(2, 1.5, 0.9) })
  const [x, frente] = [centro(3), centro(2) + CUADRA / 2 - 0.5]
  pieza(g, new BoxGeometry(2.4, 2.3, 4), cal, [x, 1.15, frente - 2])
  pieza(g, new SphereGeometry(1.05, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), cupula, [x, 2.3, frente - 2.9])
  pieza(g, new CylinderGeometry(1.06, 1.06, 0.35, 28), cal, [x, 2.2, frente - 2.9])
  for (const s of [1, -1]) {
    pieza(g, new BoxGeometry(0.85, 3.5, 0.85), cal, [x + s * 1.45, 1.75, frente - 0.42])
    pieza(g, new BoxGeometry(0.5, 0.6, 0.9), oscuro, [x + s * 1.45, 2.95, frente - 0.42])
    pieza(g, new SphereGeometry(0.45, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), cupula, [x + s * 1.45, 3.5, frente - 0.42])
    pieza(g, new BoxGeometry(0.05, 0.42, 0.05), oscuro, [x + s * 1.45, 4.12, frente - 0.42])
    pieza(g, new BoxGeometry(0.24, 0.05, 0.05), oscuro, [x + s * 1.45, 4.2, frente - 0.42])
  }
  pieza(g, new BoxGeometry(0.75, 1.2, 0.05), oscuro, [x, 0.6, frente + 0.01])
  pieza(g, new CylinderGeometry(0.28, 0.28, 0.05, 20), luz, [x, 1.75, frente + 0.01], [Math.PI / 2, 0, 0]).castShadow = false
  juntarEn(g)
  const brillo = crearHalo(4.2, 0.55) // la luz que la alumbra desde el atrio
  brillo.position.set(x, 1.4, frente + 0.8)
  grupo.add(g, brillo)
}

function ponerKiosco(grupo) {
  const g = new Group()
  const piedra = new MeshStandardMaterial({ color: '#d8d0c0', roughness: 0.9 })
  pieza(g, new CylinderGeometry(1.25, 1.35, 0.25, 8), piedra, [0, 0.12, 0])
  for (let k = 0; k < 8; k++) pieza(g, new CylinderGeometry(0.05, 0.05, 0.85, 6), piedra, [Math.cos((k * Math.PI) / 4) * 1.05, 0.67, Math.sin((k * Math.PI) / 4) * 1.05])
  pieza(g, new ConeGeometry(1.5, 0.6, 8), new MeshStandardMaterial({ color: '#2f7a5a', roughness: 0.6 }), [0, 1.38, 0])
  pieza(g, new CylinderGeometry(1.2, 1.2, 0.05, 8), new MeshBasicMaterial({ color: new Color(1.8, 1.3, 0.7) }), [0, 1.08, 0]).castShadow = false
  juntarEn(g)
  const brillo = crearHalo(3.6, 0.7)
  brillo.position.set(0, 0.9, 0)
  grupo.add(g, brillo)
}

/** Árboles en los patios, en la plaza y en el campo. */
function ponerArboles(grupo, azar) {
  const lista = []
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const clave = `${i},${j}`
      if (clave === PLAZA || clave === IGLESIA) continue
      for (let k = 0; k < 1 + (azar() < 0.5); k++) lista.push([centro(i) + (azar() - 0.5) * 0.9, centro(j) + (azar() - 0.5) * 0.9, 0.6 + azar() * 0.2, 1.1])
    }
  }
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + 0.3
    lista.push([centro(3) + Math.cos(a) * 2.05, centro(3) + Math.sin(a) * 2.05, 0.5 + azar() * 0.12, 0.55])
  }
  for (let k = 0; k < 90; k++) {
    const [a, r] = [azar() * Math.PI * 2, MITAD + 2.5 + azar() * 14]
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r]
    if (Math.max(Math.abs(x), Math.abs(z)) < MITAD + 1.8) continue
    lista.push([x, z, 0.8 + azar() * 0.6, 0.5])
  }
  const verdes = ['#2f5a3a', '#3d6b40', '#285036', '#46703f']
  const copa = lista.map(([x, z, t, tronco], k) => [[x, tronco + t * 0.7, z], azar() * 6, [t, t * 0.85, t], verdes[k % 4]])
  const troncos = lista.map(([x, z, , tronco]) => [[x, tronco / 2, z], 0, [1, tronco, 1]])
  grupo.add(
    copias(new IcosahedronGeometry(1, 2), new MeshStandardMaterial({ roughness: 0.9 }), copa),
    copias(new CylinderGeometry(0.07, 0.1, 1, 6), new MeshStandardMaterial({ color: '#4a3424', roughness: 1 }), troncos),
  )
}

/** Faroles a la orilla de las calles, cada media cuadra. @returns dónde quedó cada luz */
function ponerFaroles(grupo) {
  const luces = []
  for (let k = 0; k <= N; k++) {
    for (let q = 0; q < N * 2; q++) {
      const a = linea(0) + ((q + 0.5) * PASO) / 2
      const lado = (q % 2 ? 1 : -1) * (CALLE / 2 - 0.12)
      luces.push([linea(k) + lado, a], [a, linea(k) + lado])
    }
  }
  for (const [x, z] of [[-1.9, -1.9], [1.9, -1.9], [-1.9, 1.9], [1.9, 1.9]]) luces.push([centro(3) + x, centro(3) + z])
  const postes = luces.map(([x, z]) => [[x, 0.47, z], 0, [1, 1, 1]])
  const focos = luces.map(([x, z]) => [[x, 0.97, z], 0, [1, 1, 1]])
  grupo.add(
    copias(new CylinderGeometry(0.03, 0.045, 0.95, 6), new MeshStandardMaterial({ color: '#22262e', roughness: 0.6 }), postes),
    copias(new SphereGeometry(0.07, 10, 6), new MeshBasicMaterial({ color: new Color(2.2, 1.7, 1.1) }), focos, { sombra: false }),
  )
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(luces.flatMap(([x, z]) => [x, 0.97, z]), 3))
  const puntos = new Points(geo, new PointsMaterial({ map: resplandor(), color: '#ffc47a', size: 1.25, transparent: true, depthWrite: false, blending: AdditiveBlending }))
  grupo.add(puntos)
  return luces
}

let mancha
/** Brillo redondo, blanco: cada uso le pone su color. */
function resplandor() {
  mancha ??= textura(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    for (const [p, a] of [[0, 1], [0.15, 0.6], [0.4, 0.15], [1, 0]]) g.addColorStop(p, `rgba(255,255,255,${a})`)
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  })
  return mancha
}

/** El suelo pintado: calles empedradas, banquetas, patios, plaza y atrio, y la luz de los faroles en el piso. */
function crearSuelo(luces) {
  const lado = detalle(2048)
  const k = lado / TAMANO
  const px = (v) => (v + TAMANO / 2) * k
  const cuadra = (c, i, j, dentro, color) => {
    c.fillStyle = color
    c.fillRect(px(centro(i) - CUADRA / 2 + dentro), px(centro(j) - CUADRA / 2 + dentro), (CUADRA - dentro * 2) * k, (CUADRA - dentro * 2) * k)
  }
  const mapa = textura(lado, lado, (c) => {
    c.fillStyle = '#3a4530'
    c.fillRect(0, 0, lado, lado)
    const piedra = document.createElement('canvas')
    piedra.width = piedra.height = 64
    const p = piedra.getContext('2d')
    p.fillStyle = '#3f424b'
    p.fillRect(0, 0, 64, 64)
    const azar = crearAzar(5)
    for (let i = 0; i < 150; i++) {
      const g = Math.floor(70 + azar() * 26)
      p.fillStyle = `rgb(${g},${g - 4},${g - 10})`
      p.beginPath()
      p.ellipse(azar() * 64, azar() * 64, 2.2 + azar() * 1.6, 1.8 + azar() * 1.2, azar() * 3, 0, 7)
      p.fill()
    }
    c.fillStyle = c.createPattern(piedra, 'repeat')
    c.fillRect(px(-MITAD - CALLE / 2), px(-MITAD - CALLE / 2), (MITAD * 2 + CALLE) * k, (MITAD * 2 + CALLE) * k)
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const clave = `${i},${j}`
        cuadra(c, i, j, 0, '#8d8a83') // banqueta
        cuadra(c, i, j, 0.28, clave === PLAZA ? '#3f5a33' : clave === IGLESIA ? '#a69c8a' : '#4a5638')
      }
    }
    // Plaza: andadores en cruz y en círculo
    const [x, z] = [px(centro(3)), px(centro(3))]
    c.strokeStyle = '#bdb3a2'
    c.lineWidth = 0.45 * k
    c.beginPath()
    for (const [a, b] of [[-1, -1], [1, -1]]) {
      c.moveTo(x + a * 2.35 * k, z + b * 2.35 * k)
      c.lineTo(x - a * 2.35 * k, z - b * 2.35 * k)
    }
    c.moveTo(x + 1.9 * k, z)
    c.arc(x, z, 1.9 * k, 0, Math.PI * 2)
    c.stroke()
    c.strokeRect(x - 2.35 * k, z - 2.35 * k, 4.7 * k, 4.7 * k)
  })
  mapa.anisotropy = 8
  const lado2 = detalle(1024)
  const k2 = lado2 / TAMANO
  const luz = textura(lado2, lado2, (c) => {
    c.fillStyle = '#000'
    c.fillRect(0, 0, lado2, lado2)
    c.globalCompositeOperation = 'lighter'
    const charco = (x, z, r, color) => {
      const [cx, cz, rr] = [(x + TAMANO / 2) * k2, (z + TAMANO / 2) * k2, r * k2]
      const g = c.createRadialGradient(cx, cz, 0, cx, cz, rr)
      g.addColorStop(0, color)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = g
      c.fillRect(cx - rr, cz - rr, rr * 2, rr * 2)
    }
    for (const [x, z] of luces) charco(x, z, 1.8, 'rgba(255,176,96,0.62)')
    charco(centro(3), centro(3), 3.2, 'rgba(255,190,120,0.45)')
    charco(centro(3), centro(2) + 2.6, 3.4, 'rgba(255,190,120,0.5)')
  })
  const suelo = pieza(new Group(), new PlaneGeometry(TAMANO, TAMANO).rotateX(-Math.PI / 2), new MeshStandardMaterial({ map: mapa, emissive: '#ffffff', emissiveMap: luz, emissiveIntensity: 0.9, roughness: 0.92 }))
  suelo.castShadow = false
  const campo = new Mesh(new PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#3a4530', roughness: 1 }))
  campo.position.y = -0.02
  campo.receiveShadow = true
  return [suelo, campo]
}

/** Lomas a lo lejos: se ven cuando la cámara baja. */
function ponerLomas(grupo, azar) {
  const mat = new MeshStandardMaterial({ color: '#1d2b24', roughness: 1 })
  for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2 + azar()
    const loma = new Mesh(new SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat)
    loma.position.set(Math.cos(a) * (70 + azar() * 20), -0.5, Math.sin(a) * (70 + azar() * 20))
    loma.scale.set(18 + azar() * 12, 5 + azar() * 6, 14 + azar() * 8)
    grupo.add(loma)
  }
}

// --- Rutas ---

const distancia = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** Por las calles, de una casa a otra: a la esquina, a lo largo y a lo ancho, y a la puerta. */
function trazar(a, b) {
  let puntos = [a.calle, b.calle]
  const misma = a.extremos.every((p, k) => distancia(p, b.extremos[k]) < 1e-6)
  if (!misma) {
    let mejor = Infinity
    for (const A of a.extremos) {
      for (const B of b.extremos) {
        const costo = distancia(a.calle, A) + Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) + distancia(B, b.calle)
        if (costo < mejor) [mejor, puntos] = [costo, [a.calle, A, [B[0], A[1]], B, b.calle]]
      }
    }
  }
  const v = puntos.filter((p, k) => k === 0 || distancia(p, puntos[k - 1]) > 1e-3).map(([x, z]) => new Vector3(x, 0, z))
  // Esquinas redondeadas
  const ruta = new CurvePath()
  let actual = v[0]
  for (let k = 1; k < v.length - 1; k++) {
    const [antes, punto, despues] = [v[k - 1], v[k], v[k + 1]]
    const r = Math.min(0.9, punto.distanceTo(antes) / 2, punto.distanceTo(despues) / 2)
    const entra = punto.clone().addScaledVector(antes.clone().sub(punto).normalize(), r)
    const sale = punto.clone().addScaledVector(despues.clone().sub(punto).normalize(), r)
    if (actual.distanceTo(entra) > 1e-3) ruta.add(new LineCurve3(actual, entra))
    ruta.add(new QuadraticBezierCurve3(entra, punto, sale))
    actual = sale
  }
  ruta.add(new LineCurve3(actual, v.at(-1)))
  return ruta
}

const VERTICES = `
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`
// La luz va hasta la cabeza (donde va la moto) y se apaga hacia atrás; lo ya recorrido queda tenue.
const PIXELES = `
uniform float uCabeza;
uniform float uCola;
uniform float uRastro;
uniform float uBrillo;
uniform vec3 uColor;
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  float d = uCabeza - vUv.x;
  if (d < 0.0) discard;
  float cola = exp(-d / uCola);
  float a = max(cola, uRastro) * uBrillo;
  float t = abs(vUv.y * 2.0 - 1.0);
  float nucleo = 1.0 - smoothstep(0.04, 0.14, t);
  float halo = pow(1.0 - t, 2.5) * 0.6;
  vec3 color = mix(uColor, vec3(1.0), nucleo * cola * 0.8) * (nucleo * 1.6 + halo) * a;
  #ifdef USE_FOG
    color *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
  #endif
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

/** Cinta plana sobre la calle, que el sombreador enciende de un extremo al otro. */
function crearCinta(ruta, ancho = 1.1) {
  const m = Math.max(8, Math.ceil(ruta.getLength() * 5))
  const p = ruta.getSpacedPoints(m)
  const [pos, uv, indices] = [[], [], []]
  for (let k = 0; k <= m; k++) {
    const t = p[Math.min(m, k + 1)].clone().sub(p[Math.max(0, k - 1)]).normalize()
    const [lx, lz] = [(-t.z * ancho) / 2, (t.x * ancho) / 2]
    pos.push(p[k].x + lx, 0.05, p[k].z + lz, p[k].x - lx, 0.05, p[k].z - lz)
    uv.push(k / m, 0, k / m, 1)
    if (k < m) indices.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2)
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  const mat = new ShaderMaterial({
    uniforms: UniformsUtils.merge([UniformsLib.fog, { uCabeza: { value: 0 }, uCola: { value: 0.2 }, uRastro: { value: 0 }, uBrillo: { value: 1 }, uColor: { value: new Color('#2a8bff') } }]),
    vertexShader: VERTICES, fragmentShader: PIXELES, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: true,
  })
  const malla = new Mesh(geo, mat)
  malla.renderOrder = 2
  return malla
}

/** Motitos de reparto, todas en una malla. Miden casi un metro: a esta distancia se distinguen. */
function crearMotitos(cuantas) {
  const pintar = (geo, hex) => {
    const c = new Color(hex)
    return geo.setAttribute('color', new Float32BufferAttribute(Array.from({ length: geo.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3))
  }
  const partes = [
    pintar(new CapsuleGeometry(0.075, 0.3, 4, 10).rotateZ(Math.PI / 2).translate(0.02, 0.17, 0), COLOR.electrico),
    ...[-0.2, 0.22].map((x) => pintar(new CylinderGeometry(0.085, 0.085, 0.05, 14).rotateX(Math.PI / 2).translate(x, 0.085, 0), '#15181f')),
    pintar(new BoxGeometry(0.2, 0.18, 0.2).translate(-0.15, 0.37, 0), '#f3f5f9'),
    pintar(new CapsuleGeometry(0.06, 0.14, 4, 8).rotateZ(-0.25).translate(0.03, 0.38, 0), '#1760c4'),
    pintar(new SphereGeometry(0.065, 12, 8).translate(0.07, 0.55, 0), '#ffffff'),
  ]
  const motos = new InstancedMesh(mergeGeometries(partes).scale(2.1, 2.1, 2.1), new MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }), cuantas)
  motos.frustumCulled = false // se mueven: no sirve la esfera que las envuelve al principio
  return motos
}

/** Marcador de mapa que mide 1 de alto, con la punta abajo. */
const crearAlfiler = () => mergeGeometries([new SphereGeometry(0.3, 20, 14).translate(0, 0.72, 0), new ConeGeometry(0.25, 0.58, 20).rotateX(Math.PI).translate(0, 0.29, 0)])

/** Aro que se abre en el piso. */
function crearAro(color) {
  const aro = new Mesh(new RingGeometry(0.42, 0.6, 48).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }))
  aro.position.y = 0.07
  aro.renderOrder = 3
  return aro
}

export function crearMapa() {
  const azar = crearAzar(23)
  const grupo = new Group()
  const casas = crearCasas(azar)
  // Negocios cerca del centro (lo que se ve), separados entre sí
  const negocios = []
  const barajadas = [...casas]
  for (let k = barajadas.length - 1; k > 0; k--) {
    const otra = Math.floor(azar() * (k + 1))
    ;[barajadas[k], barajadas[otra]] = [barajadas[otra], barajadas[k]]
  }
  for (const c of barajadas) {
    if (negocios.length < 7 && c.w > 1.2 && Math.hypot(...c.calle) < 15 && negocios.every((n) => distancia(n.calle, c.calle) > 9)) negocios.push(c)
  }
  ponerCasas(grupo, casas, negocios, azar)
  ponerIglesia(grupo)
  ponerKiosco(grupo)
  ponerArboles(grupo, azar)
  grupo.add(...crearSuelo(ponerFaroles(grupo)))
  ponerLomas(grupo, azar)

  // Cada negocio tiene su marcador azul, que flota
  const alfiler = crearAlfiler()
  const azul = new MeshStandardMaterial({ color: COLOR.electrico, emissive: COLOR.electrico, emissiveIntensity: 0.9, roughness: 0.3 })
  const brilloAzul = new SpriteMaterial({ map: resplandor(), color: '#3d9bff', blending: AdditiveBlending, depthWrite: false, opacity: 0.8 })
  const marcas = negocios.map((c) => {
    const m = new Mesh(alfiler, azul)
    m.position.set(c.x, c.h + 0.5, c.z)
    const brillo = new Sprite(brilloAzul)
    brillo.scale.setScalar(2.2)
    brillo.position.set(c.x, c.h + 0.9, c.z)
    grupo.add(m, brillo)
    return { m, base: c.h + 0.5 }
  })

  // Pedidos: del negocio a una casa a la distancia de un paseo
  const rutas = []
  for (let k = 0; rutas.length < RUTAS && k < 2000; k++) {
    const desde = negocios[k % negocios.length]
    const hasta = casas[Math.floor(azar() * casas.length)]
    const lejos = Math.abs(desde.calle[0] - hasta.calle[0]) + Math.abs(desde.calle[1] - hasta.calle[1])
    if (negocios.includes(hasta) || lejos < 9 || lejos > 24 || Math.hypot(...hasta.calle) > 17) continue
    const ruta = trazar(desde, hasta)
    const largo = ruta.getLength()
    const cinta = crearCinta(ruta)
    cinta.material.uniforms.uCola.value = 5 / largo
    cinta.visible = false
    grupo.add(cinta)
    rutas.push({ ruta, largo, cinta, hasta, inicio: ruta.getPointAt(0), fin: ruta.getPointAt(1), duracion: SALIDA + largo / VELOCIDAD + LLEGADA })
  }

  // Varios turnos a la vez; cada uno recorre sus rutas una tras otra, siempre igual: se puede saber qué pasa en cualquier segundo.
  const motos = crearMotitos(TURNOS)
  const naranja = new MeshStandardMaterial({ color: '#ff6a2b', emissive: '#ff6a2b', emissiveIntensity: 0.8, roughness: 0.3 })
  const turnos = Array.from({ length: Math.min(TURNOS, rutas.length) }, (_, s) => {
    const lista = rutas.filter((_, k) => k % TURNOS === s)
    const faro = crearHalo(1.1, 0.9)
    const [sale, llega] = [crearAro(COLOR.electrico), crearAro('#ff7a3d')]
    const destino = new Mesh(alfiler, naranja)
    grupo.add(faro, sale, llega, destino)
    return { lista, ciclo: lista.reduce((suma, r) => suma + r.duracion, 0), desfase: s * 2.3, faro, sale, llega, destino }
  })
  grupo.add(motos)

  const uno = new Object3D()
  const [donde, rumbo] = [new Vector3(), new Vector3()]
  return {
    grupo,
    mover(t) {
      for (const [k, { m, base }] of marcas.entries()) {
        m.position.y = base + Math.sin(t * 2 + k) * 0.1
        m.rotation.y = t * 0.8 + k
      }
      for (const r of rutas) r.cinta.visible = false
      for (const [s, turno] of turnos.entries()) {
        let tau = (t + turno.desfase) % turno.ciclo
        let r = turno.lista[0]
        for (const x of turno.lista) {
          r = x
          if (tau < x.duracion) break
          tau -= x.duracion
        }
        const viaje = r.largo / VELOCIDAD
        const q = limitar((tau - SALIDA) / viaje)
        const cabeza = mezclar(q, suave(q), 0.5) // arranca y frena sin brusquedad
        const llegada = limitar((tau - SALIDA - viaje) / LLEGADA)
        const u = r.cinta.material.uniforms
        u.uCabeza.value = cabeza
        u.uRastro.value = 0.16
        u.uBrillo.value = fase(tau, 0, 0.4) * (1 - fase(llegada, 0.3, 1))
        r.cinta.visible = true

        r.ruta.getPointAt(cabeza, donde)
        r.ruta.getTangentAt(cabeza, rumbo)
        const tam = fase(tau, 0, 0.45, rebote) * (1 - fase(llegada, 0.2, 0.45))
        uno.position.copy(donde)
        uno.rotation.set(0, Math.atan2(-rumbo.z, rumbo.x), 0)
        uno.scale.setScalar(Math.max(0.0001, tam))
        uno.updateMatrix()
        motos.setMatrixAt(s, uno.matrix)
        turno.faro.position.set(donde.x + rumbo.x * 0.75, 0.42, donde.z + rumbo.z * 0.75)
        turno.faro.scale.setScalar(1.1 * tam + 0.0001)

        const { inicio, fin } = r
        const abre = fase(tau, 0, 1.3, (x) => x)
        turno.sale.position.set(inicio.x, 0.07, inicio.z)
        turno.sale.scale.setScalar(0.6 + abre * 2.6)
        turno.sale.material.opacity = (1 - abre) * 0.9
        const cierra = fase(llegada, 0, 0.55, (x) => x)
        turno.llega.position.set(fin.x, 0.07, fin.z)
        turno.llega.scale.setScalar(0.6 + cierra * 3)
        turno.llega.material.opacity = llegada > 0 ? (1 - cierra) * 0.95 : 0
        const { hasta } = r
        turno.destino.position.set(hasta.x, hasta.h + 0.45 + Math.sin(t * 3) * 0.06, hasta.z)
        turno.destino.scale.setScalar(Math.max(0.0001, fase(llegada, 0, 0.25, rebote) * (1 - fase(llegada, 0.8, 1))))
      }
      motos.instanceMatrix.needsUpdate = true
    },
  }
}
