// Moto de reparto con su repartidor. Avanza hacia +x; la cámara ve el lado +z. Medidas en metros aproximados.
import {
  BoxGeometry, BufferGeometry, CatmullRomCurve3, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, LatheGeometry, MeshBasicMaterial, MeshPhysicalMaterial, NoColorSpace,
  PlaneGeometry, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { COLOR, dibujarSimbolo, juntarEn, material, pieza, textura, tramo } from './comun.js'
import { acabado, barniz } from './superficies.js'

const CAJA_Y = 1.37
const ALTO_RUEDA = 0.36

/** Perfil visto de lado, abultado como lámina prensada. @param abulta cuánto del grosor es curva, por lado */
function perfil(dibujar, grosor, bisel = 0.05, abulta = bisel) {
  const forma = new Shape()
  dibujar(forma)
  const recto = Math.max(0.001, grosor + 2 * bisel - 2 * abulta)
  const g = new ExtrudeGeometry(forma, { depth: recto, bevelSize: bisel, bevelThickness: abulta, bevelSegments: 8, curveSegments: 18 })
  return toCreasedNormals(g.translate(0, 0, -recto / 2), 0.7)
}

/**
 * Brazo, pierna o torso: un tubo que sigue unos puntos, con grosor variable y arrugas en la tela.
 * @param radios uno por punto. @param de, a parte del tubo que se dibuja, de 0 a 1: para cintas encima
 */
function miembro(grupo, puntos, radios, mat, { ancho = 1, pliegues = 0, de = 0, a = 1, crece = 0 } = {}) {
  const curva = new CatmullRomCurve3(puntos.map((p) => new Vector3(...p)), false, 'catmullrom', 0.4)
  const entero = de === 0 && a === 1
  const [n, lados] = [entero ? 46 : 8, 22]
  const [pos, uv, idx] = [[], [], []]
  const largo = curva.getLength()
  for (let i = 0; i <= n; i++) {
    const u = de + ((a - de) * i) / n
    const c = curva.getPoint(u)
    const t = curva.getTangent(u)
    const lado = new Vector3(0, 0, 1).addScaledVector(t, -t.z).normalize()
    const frente = new Vector3().crossVectors(lado, t)
    const k = u * (radios.length - 1)
    const b = Math.min(radios.length - 2, Math.floor(k))
    const q = k - b
    let r = radios[b] + (radios[b + 1] - radios[b]) * q * q * (3 - 2 * q)
    if (entero) r *= Math.sqrt(Math.max(0.0001, 1 - Math.max(0, 1 - Math.min(u, 1 - u) / 0.09) ** 2)) // puntas redondas
    for (let j = 0; j <= lados; j++) {
      const g = (j / lados) * Math.PI * 2
      const arruga = pliegues * r * (Math.sin(u * 34 + Math.sin(g * 2 + u * 5) * 1.9) * 0.6 + Math.sin(u * 63 + g * 2) * 0.4)
      const rr = r + arruga + crece
      const p = c.clone().addScaledVector(frente, Math.cos(g) * rr).addScaledVector(lado, Math.sin(g) * rr * ancho)
      pos.push(p.x, p.y, p.z)
      uv.push((j / lados) * r * 6, u * largo * 1.4)
      if (i < n && j < lados) {
        const v = i * (lados + 1) + j
        idx.push(v, v + 1, v + lados + 1, v + 1, v + lados + 2, v + lados + 1)
      }
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  geo.computeVertexNormals()
  // Que no se note la costura donde se cierra el tubo.
  const normal = geo.attributes.normal
  for (let i = 0; i <= n; i++) {
    const [x, y] = [i * (lados + 1), i * (lados + 1) + lados]
    const m = new Vector3().fromBufferAttribute(normal, x).add(new Vector3().fromBufferAttribute(normal, y)).normalize()
    normal.setXYZ(x, m.x, m.y, m.z)
    normal.setXYZ(y, m.x, m.y, m.z)
  }
  return pieza(grupo, geo, mat)
}

function crearDibujoLlanta() {
  const t = textura(64, 256, (c, w, h) => {
    c.fillStyle = '#8a8a8a'
    c.fillRect(0, 0, w, h)
    c.strokeStyle = '#000'
    c.lineWidth = 9
    for (const s of [0, h]) { // arriba y abajo de la textura es lo que toca el piso
      for (const d of [-64, 0, 64]) {
        c.beginPath()
        c.moveTo(32 + d, s)
        c.lineTo(d + 64, s + 52)
        c.moveTo(32 + d, s)
        c.lineTo(d + 64, s - 52)
        c.stroke()
      }
    }
    c.lineWidth = 3
    for (const y of [70, 78, 178, 186]) c.strokeRect(-4, y, w + 8, 0)
  }, [26, 1])
  t.colorSpace = NoColorSpace
  return t
}

function crearRueda(x, mats) {
  const rueda = new Group()
  rueda.position.set(x, ALTO_RUEDA, 0)
  pieza(rueda, new TorusGeometry(0.275, 0.085, 22, 64), mats.goma)
  const rin = [[0.165, -0.05], [0.2, -0.064], [0.212, -0.058], [0.205, -0.045], [0.185, -0.03], [0.185, 0.03], [0.205, 0.045], [0.212, 0.058], [0.2, 0.064], [0.165, 0.05]].map(([r, y]) => new Vector2(r, y))
  pieza(rueda, new LatheGeometry(rin, 56), mats.aluminio, [0, 0, 0], [Math.PI / 2, 0, 0])
  const centro = [[0.001, 0.075], [0.03, 0.074], [0.042, 0.06], [0.06, 0.045], [0.062, -0.045], [0.042, -0.06], [0.001, -0.07]].map(([r, y]) => new Vector2(r, y))
  pieza(rueda, new LatheGeometry(centro, 28), mats.aluminio, [0, 0, 0], [Math.PI / 2, 0, 0])
  const rayo = perfil((f) => {
    f.moveTo(0.04, -0.022)
    f.quadraticCurveTo(0.11, -0.012, 0.19, -0.026)
    f.lineTo(0.19, 0.026)
    f.quadraticCurveTo(0.11, 0.012, 0.04, 0.022)
  }, 0.03, 0.006)
  for (let i = 0; i < 6; i++) pieza(rueda, rayo.clone(), mats.aluminio, [0, 0, 0], [0, 0, (i / 6) * Math.PI * 2])
  for (const z of [0.066, -0.066]) {
    pieza(rueda, new TorusGeometry(0.115, 0.022, 4, 48), mats.disco, [0, 0, z]).scale.z = 0.16
    for (let i = 0; i < 5; i++) pieza(rueda, new CylinderGeometry(0.007, 0.007, 0.012, 8), mats.negro, [Math.cos(i * 1.257) * 0.05, Math.sin(i * 1.257) * 0.05, z], [Math.PI / 2, 0, 0])
  }
  return rueda
}

/** Casco cerrado: una esfera con mentonera. @param s tamaño */
function formaCasco(geometria, s) {
  const p = geometria.attributes.position
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
    const baja = Math.max(0, -y)
    const barba = x > 0 ? 1 + baja * 0.42 : 1 - baja * 0.1
    p.setXYZ(i, x * 1.06 * barba * s, Math.max(y, -0.8) * s, z * (0.9 - baja * 0.1) * s)
  }
  geometria.computeVertexNormals()
  return geometria
}

function crearMano(r, mats, z) {
  const mano = new Group()
  mano.position.set(0.42, 1.19, z)
  pieza(mano, new SphereGeometry(0.052, 16, 12), mats.guante, [-0.034, 0.022, 0]).scale.set(1.1, 0.72, 1.05)
  for (const d of [-0.039, -0.013, 0.013, 0.039]) pieza(mano, new TorusGeometry(0.035, 0.0145, 8, 14, 3.9), mats.guante, [0, 0, d], [0, 0, -1.5])
  miembro(mano, [[-0.05, 0.005, 0], [-0.015, -0.034, Math.sign(z) * -0.03], [0.02, -0.032, Math.sign(z) * -0.035]], [0.018, 0.016, 0.013], mats.guante)
  r.add(mano)
}

function crearRepartidor(mats) {
  const r = new Group()
  const { chamarra, pantalon, piel, casco, visera, zapato, suela, cinta, negro } = mats
  const torso = [[-0.34, 0.9, 0], [-0.325, 1.04, 0], [-0.265, 1.22, 0], [-0.185, 1.39, 0], [-0.15, 1.5, 0], [-0.135, 1.56, 0]]
  const gruesos = [0.13, 0.142, 0.15, 0.142, 0.095, 0.06]
  miembro(r, torso, gruesos, chamarra, { ancho: 1.42, pliegues: 0.035 })
  miembro(r, torso, gruesos, cinta, { ancho: 1.42, pliegues: 0.035, crece: 0.003, de: 0.33, a: 0.39 })
  miembro(r, torso, gruesos, chamarra, { ancho: 1.42, crece: 0.012, de: 0.1, a: 0.17 }) // resorte de la chamarra
  miembro(r, [[-0.165, 1.46, 0], [-0.145, 1.515, 0], [-0.13, 1.565, 0]], [0.105, 0.088, 0.08], chamarra, { ancho: 1.05 }) // cuello
  miembro(r, [[-0.14, 1.52, 0], [-0.12, 1.6, 0], [-0.1, 1.68, 0]], [0.062, 0.06, 0.06], piel)

  const cabeza = new Group()
  cabeza.position.set(-0.07, 1.705, 0)
  cabeza.rotation.z = -0.05
  const franja = (phi, theta, s) => formaCasco(new SphereGeometry(1, 44, 22, Math.PI * (1 - phi), Math.PI * phi * 2, Math.PI * theta[0], Math.PI * (theta[1] - theta[0])), s)
  pieza(cabeza, formaCasco(new SphereGeometry(1, 48, 36), 0.183), casco)
  pieza(cabeza, franja(0.475, [0.315, 0.64], 0.1855), negro) // empaque
  pieza(cabeza, franja(0.455, [0.33, 0.622], 0.189), visera)
  for (const z of [0.045, -0.045]) pieza(cabeza, new TorusGeometry(0.182, 0.008, 6, 44, 2.1), mats.azul, [-0.002, 0.005, z], [0, 0, 1.35]).scale.set(1.03, 0.98, 1)
  pieza(cabeza, new TorusGeometry(0.118, 0.012, 8, 36), negro, [0.01, -0.143, 0], [Math.PI / 2, 0, 0]).scale.set(1.25, 1.05, 1)
  r.add(cabeza)

  for (const s of [1, -1]) {
    const brazo = [[-0.185, 1.43, s * 0.15], [-0.12, 1.32, s * 0.235], [0.005, 1.165, s * 0.295], [0.16, 1.15, s * 0.295], [0.365, 1.198, s * 0.27]]
    const gb = [0.082, 0.078, 0.068, 0.058, 0.046]
    miembro(r, brazo, gb, chamarra, { pliegues: 0.075 })
    miembro(r, brazo, gb, cinta, { pliegues: 0.075, crece: 0.003, de: 0.29, a: 0.35 })
    miembro(r, brazo, gb, negro, { crece: 0.004, de: 0.91, a: 0.97 })
    crearMano(r, mats, s * 0.27)
    const pierna = [[-0.35, 0.945, s * 0.085], [-0.14, 0.965, s * 0.125], [0.07, 0.965, s * 0.155], [0.165, 0.89, s * 0.158], [0.168, 0.7, s * 0.15], [0.15, 0.5, s * 0.145]]
    miembro(r, pierna, [0.108, 0.1, 0.085, 0.079, 0.07, 0.066], pantalon, { pliegues: 0.06 })
    tramo(r, [0.15, 0.53, s * 0.145], [0.15, 0.47, s * 0.145], 0.042, mats.calceta)
    pieza(r, perfil((f) => {
      f.moveTo(0.1, 0.44)
      f.quadraticCurveTo(0.085, 0.5, 0.115, 0.53)
      f.lineTo(0.185, 0.525)
      f.quadraticCurveTo(0.23, 0.475, 0.3, 0.465)
      f.quadraticCurveTo(0.345, 0.455, 0.34, 0.435)
    }, 0.052, 0.016, 0.034), zapato, [0, 0, s * 0.145])
    pieza(r, new RoundedBoxGeometry(0.29, 0.032, 0.104, 3, 0.014), suela, [0.217, 0.425, s * 0.145])
    for (let i = 0; i < 3; i++) pieza(r, new RoundedBoxGeometry(0.01, 0.008, 0.06, 1, 0.003), negro, [0.2 + i * 0.026, 0.523 - i * 0.019, s * 0.145], [0, 0, -0.65])
  }
  return r
}

function crearCaja(mats) {
  const caja = new Group()
  pieza(caja, new RoundedBoxGeometry(0.66, 0.56, 0.62, 6, 0.05), mats.caja, [0, -0.02, 0])
  pieza(caja, new RoundedBoxGeometry(0.64, 0.02, 0.6, 2, 0.008), mats.negro, [0, 0.235, 0])
  pieza(caja, new RoundedBoxGeometry(0.69, 0.12, 0.65, 6, 0.05), mats.tapa, [0, 0.3, 0])
  pieza(caja, new RoundedBoxGeometry(0.5, 0.02, 0.46, 3, 0.01), mats.tapa, [0, 0.365, 0])
  for (const x of [-0.2, 0.2]) pieza(caja, new RoundedBoxGeometry(0.07, 0.09, 0.02, 2, 0.008), mats.negro, [x, 0.235, 0.322])
  for (const [x, z] of [[-0.3, 0.28], [0.3, 0.28], [-0.3, -0.28], [0.3, -0.28]]) pieza(caja, new RoundedBoxGeometry(0.1, 0.1, 0.1, 3, 0.03), mats.negro, [x, -0.262, z])
  pieza(caja, new RoundedBoxGeometry(0.61, 0.032, 0.012, 2, 0.004), mats.cinta, [0, -0.235, 0.309])
  pieza(caja, new RoundedBoxGeometry(0.012, 0.032, 0.57, 2, 0.004), mats.cinta, [-0.329, -0.235, 0])
  const logo = textura(512, 512, (c) => {
    c.scale(5.12, 5.12)
    dibujarSimbolo(c, '#071f50', '#0785f9')
  })
  // Con la misma luz que la caja: una calca, no un letrero.
  const calca = material('#ffffff', { map: logo, transparent: true, roughness: 0.45 })
  for (const z of [1, -1]) pieza(caja, new PlaneGeometry(0.4, 0.4), calca, [0.01, 0.0, z * 0.3115], [0, z > 0 ? 0 : Math.PI, 0]).castShadow = false
  return caja
}

function crearMateriales() {
  const cromo = { metalness: 1, roughness: 0.16 }
  return {
    goma: material('#191b21', { roughness: 0.82, bumpMap: crearDibujoLlanta(), bumpScale: 5 }),
    aluminio: material('#b9c1cc', { metalness: 0.95, roughness: 0.32 }), metal: material('#d5dbe4', cromo), disco: material('#8d939c', { metalness: 1, roughness: 0.35 }),
    azul: barniz('#0574ea'), blanco: barniz('#f2f5fa', { metalness: 0 }), marino: barniz('#0a2358'), casco: barniz('#f6f8fb', { metalness: 0, roughness: 0.3 }),
    negro: material('#14171f', { roughness: 0.62 }), asiento: acabado('cuero', '#23262f', { roughness: 0.55 }),
    caja: material('#f1f4f9', { roughness: 0.48 }), tapa: barniz('#0572e6', { clearcoat: 0.5, clearcoatRoughness: 0.2, metalness: 0 }),
    chamarra: acabado('tela', '#1760c4', { roughness: 0.8 }), pantalon: acabado('tela', '#2b3550', { roughness: 0.95 }),
    cinta: material('#e8edf2', { roughness: 0.28, metalness: 0.35, emissive: '#9fb2c4', emissiveIntensity: 0.16 }), piel: material('#a5683f', { roughness: 0.6 }),
    visera: new MeshPhysicalMaterial({ color: '#0b1526', roughness: 0.04, metalness: 0.65, clearcoat: 1, clearcoatRoughness: 0.02 }),
    parabrisas: new MeshPhysicalMaterial({ color: '#8fb0d4', roughness: 0.05, transparent: true, opacity: 0.32, clearcoat: 1, side: DoubleSide, depthWrite: false }),
    zapato: acabado('cuero', '#f1f2f4', { roughness: 0.6 }), suela: material('#d8dce4', { roughness: 0.9 }), calceta: acabado('tela', '#e9ecf2'), guante: acabado('cuero', '#1d212c', { roughness: 0.7 }),
    faro: material('#ffffff', { emissive: '#fff1cf', emissiveIntensity: 2.4, roughness: 0.15 }), calavera: material('#b3140c', { emissive: '#ff2a1f', emissiveIntensity: 1.5, roughness: 0.2 }),
    ambar: material('#ff9a1f', { roughness: 0.25, emissive: '#ff8a00', emissiveIntensity: 0.25 }),
  }
}

/** @param separada deja cada pieza suelta, para armado.js; si no, se juntan las del mismo material */
export function crearMoto({ separada = false } = {}) {
  const moto = new Group()
  const mats = crearMateriales()
  const cuerpo = new Group()
  const ruedas = [crearRueda(-0.72, mats), crearRueda(0.8, mats)]

  // Carenado trasero
  pieza(cuerpo, perfil((f) => {
    f.moveTo(-1.0, 0.8)
    f.quadraticCurveTo(-0.96, 0.89, -0.75, 0.86)
    f.lineTo(-0.1, 0.8)
    f.quadraticCurveTo(0.0, 0.62, 0.02, 0.45)
    f.lineTo(-0.28, 0.43)
    f.quadraticCurveTo(-0.4, 0.64, -0.7, 0.68)
    f.quadraticCurveTo(-0.92, 0.7, -1.0, 0.8)
  }, 0.3, 0.06, 0.15), mats.azul)
  const nombre = textura(512, 128, (c) => {
    c.font = 'italic 800 96px "Outfit Variable", sans-serif'
    c.textBaseline = 'middle'
    c.fillStyle = '#ffffff'
    c.fillText('Pedi', 24, 68)
    c.fillStyle = '#8fd0ff'
    c.fillText('Mo', 24 + c.measureText('Pedi').width, 68)
  })
  const rotulo = new MeshBasicMaterial({ map: nombre, transparent: true, color: '#dfe6f0', polygonOffset: true, polygonOffsetFactor: -2 })
  for (const s of [1, -1]) {
    pieza(cuerpo, new PlaneGeometry(0.36, 0.09), rotulo, [-0.4, 0.775, s * 0.212], [0, s > 0 ? 0 : Math.PI, s * -0.05]).castShadow = false
    miembro(cuerpo, [[-0.95, 0.875, s * 0.17], [-0.5, 0.875, s * 0.2], [-0.12, 0.845, s * 0.19]], [0.008, 0.009, 0.008], mats.metal)
  }
  // Motor, piso y escudo delantero
  pieza(cuerpo, new RoundedBoxGeometry(0.46, 0.2, 0.24, 5, 0.08), mats.negro, [-0.5, 0.43, 0])
  pieza(cuerpo, new CylinderGeometry(0.115, 0.115, 0.05, 30), mats.aluminio, [-0.4, 0.42, 0.135], [Math.PI / 2, 0, 0])
  pieza(cuerpo, new CylinderGeometry(0.075, 0.085, 0.02, 30), mats.negro, [-0.4, 0.42, 0.168], [Math.PI / 2, 0, 0])
  for (let i = 0; i < 6; i++) pieza(cuerpo, new RoundedBoxGeometry(0.16, 0.012, 0.25, 1, 0.004), mats.aluminio, [-0.22, 0.4 + i * 0.026, 0])
  pieza(cuerpo, new RoundedBoxGeometry(0.64, 0.085, 0.42, 5, 0.036), mats.marino, [0.17, 0.36, 0])
  for (const s of [1, -1]) for (let i = 0; i < 4; i++) pieza(cuerpo, new RoundedBoxGeometry(0.4, 0.01, 0.016, 1, 0.004), mats.negro, [0.17, 0.406, s * (0.07 + i * 0.036)])
  pieza(cuerpo, perfil((f) => {
    f.moveTo(0.38, 0.36)
    f.quadraticCurveTo(0.49, 0.42, 0.49, 0.62)
    f.lineTo(0.41, 1.0)
    f.quadraticCurveTo(0.44, 1.1, 0.53, 1.07)
    f.quadraticCurveTo(0.68, 0.88, 0.66, 0.67)
    f.quadraticCurveTo(0.6, 0.44, 0.44, 0.34)
  }, 0.3, 0.06, 0.16), mats.azul)
  pieza(cuerpo, perfil((f) => {
    f.moveTo(0.585, 0.6)
    f.quadraticCurveTo(0.6, 0.78, 0.56, 0.93)
    f.quadraticCurveTo(0.66, 0.84, 0.655, 0.7)
    f.quadraticCurveTo(0.64, 0.62, 0.585, 0.6)
  }, 0.4, 0.014, 0.02), mats.blanco)
  for (let i = 0; i < 4; i++) pieza(cuerpo, new RoundedBoxGeometry(0.02, 0.014, 0.16, 1, 0.005), mats.negro, [0.722 - i * 0.008, 0.6 + i * 0.034, 0], [0, 0, 0.1])
  // Asiento, con su costura
  pieza(cuerpo, perfil((f) => {
    f.moveTo(-0.9, 0.95)
    f.quadraticCurveTo(-0.6, 0.97, -0.36, 0.905)
    f.quadraticCurveTo(-0.16, 0.885, -0.07, 0.895)
    f.lineTo(-0.08, 0.855)
    f.lineTo(-0.88, 0.905)
  }, 0.24, 0.05, 0.1), mats.asiento)
  // Horquilla, suspensión, salpicaderas y escape
  for (const z of [0.105, -0.105]) {
    tramo(cuerpo, [0.6, 0.78, z], [0.715, 0.54, z], 0.034, mats.negro)
    tramo(cuerpo, [0.7, 0.57, z], [0.8, ALTO_RUEDA, z], 0.021, mats.metal)
    pieza(cuerpo, new CylinderGeometry(0.03, 0.03, 0.03, 18), mats.negro, [0.8, ALTO_RUEDA, z], [Math.PI / 2, 0, 0])
  }
  pieza(cuerpo, new RoundedBoxGeometry(0.06, 0.1, 0.035, 3, 0.012), mats.marino, [0.7, 0.42, 0.085], [0, 0, 0.6])
  pieza(cuerpo, new TorusGeometry(0.385, 0.05, 14, 40, 1.9), mats.azul, [0.8, ALTO_RUEDA, 0], [0, 0, 0.75]).scale.z = 2
  pieza(cuerpo, new TorusGeometry(0.385, 0.045, 12, 34, 1.2), mats.negro, [-0.72, ALTO_RUEDA, 0], [0, 0, 1.9]).scale.z = 2
  const resorte = new Group()
  tramo(resorte, [0, -0.13, 0], [0, 0.13, 0], 0.014, mats.metal)
  for (let i = 0; i < 8; i++) pieza(resorte, new TorusGeometry(0.03, 0.0075, 8, 18), mats.aluminio, [0, -0.09 + i * 0.025, 0], [Math.PI / 2 + 0.12, 0, 0])
  resorte.position.set(-0.76, 0.58, 0.14)
  resorte.rotation.z = -0.22
  cuerpo.add(resorte)
  miembro(cuerpo, [[-0.3, 0.36, 0.1], [-0.42, 0.31, 0.16], [-0.6, 0.33, 0.185]], [0.02, 0.022, 0.024], mats.metal)
  miembro(cuerpo, [[-0.56, 0.33, 0.19], [-0.75, 0.37, 0.195], [-1.04, 0.46, 0.2]], [0.05, 0.064, 0.056], mats.negro)
  pieza(cuerpo, perfil((f) => {
    f.moveTo(-0.92, 0.45)
    f.lineTo(-0.66, 0.375)
    f.lineTo(-0.66, 0.335)
    f.lineTo(-0.92, 0.405)
  }, 0.004, 0.006), mats.aluminio, [0, 0, 0.262])
  pieza(cuerpo, new CylinderGeometry(0.03, 0.03, 0.03, 18), mats.metal, [-1.045, 0.462, 0.2], [0, 0, Math.PI / 2 + 0.3])
  // Manubrio, tablero, espejos, cables y luces
  tramo(cuerpo, [0.47, 1.0, 0], [0.42, 1.15, 0], 0.05, mats.marino)
  pieza(cuerpo, new RoundedBoxGeometry(0.15, 0.09, 0.24, 5, 0.04), mats.azul, [0.43, 1.185, 0], [0, 0, 0.35])
  pieza(cuerpo, new RoundedBoxGeometry(0.09, 0.012, 0.15, 3, 0.005), mats.visera, [0.4, 1.232, 0], [0, 0, 0.35])
  tramo(cuerpo, [0.42, 1.19, -0.33], [0.42, 1.19, 0.33], 0.015, mats.metal)
  for (const s of [1, -1]) {
    pieza(cuerpo, new CylinderGeometry(0.022, 0.022, 0.13, 18), mats.negro, [0.42, 1.19, s * 0.28], [Math.PI / 2, 0, 0])
    pieza(cuerpo, new CylinderGeometry(0.026, 0.026, 0.016, 18), mats.metal, [0.42, 1.19, s * 0.35], [Math.PI / 2, 0, 0])
    miembro(cuerpo, [[0.45, 1.19, s * 0.18], [0.485, 1.185, s * 0.25], [0.475, 1.18, s * 0.34]], [0.008, 0.008, 0.007], mats.metal)
    miembro(cuerpo, [[0.43, 1.2, s * 0.17], [0.42, 1.32, s * 0.22], [0.45, 1.42, s * 0.29]], [0.008, 0.007, 0.007], mats.negro)
    pieza(cuerpo, new SphereGeometry(0.066, 24, 16), mats.negro, [0.458, 1.45, s * 0.31]).scale.set(0.38, 0.72, 1.1)
    pieza(cuerpo, new CylinderGeometry(0.052, 0.052, 0.006, 28), mats.metal, [0.434, 1.45, s * 0.31], [0, 0, Math.PI / 2]).scale.set(0.7, 1, 1.15)
    miembro(cuerpo, [[0.46, 1.18, s * 0.15], [0.56, 1.13, s * 0.15], [0.57, 1.0, s * 0.13]], [0.006, 0.006, 0.006], mats.negro)
    pieza(cuerpo, new SphereGeometry(0.036, 16, 12), mats.ambar, [0.62, 0.95, s * 0.2]).scale.set(0.8, 0.6, 0.8)
    pieza(cuerpo, new SphereGeometry(0.03, 16, 12), mats.ambar, [-1.0, 0.8, s * 0.18]).scale.set(0.9, 0.6, 0.8)
  }
  pieza(cuerpo, new CylinderGeometry(0.2, 0.17, 0.24, 24, 1, true, Math.PI * 0.2, Math.PI * 0.6), mats.parabrisas, [0.36, 1.33, 0], [0, 0, 0.28]).castShadow = false
  pieza(cuerpo, new TorusGeometry(0.092, 0.012, 10, 32), mats.metal, [0.612, 1.02, 0], [0, Math.PI / 2, 0]).scale.set(1.1, 0.88, 1)
  pieza(cuerpo, new SphereGeometry(0.095, 28, 18), mats.faro, [0.59, 1.02, 0]).scale.set(0.7, 0.85, 1.08)
  pieza(cuerpo, new SphereGeometry(0.06, 20, 12), mats.calavera, [-1.05, 0.81, 0]).scale.set(0.6, 0.6, 1.9)
  pieza(cuerpo, new BoxGeometry(0.008, 0.1, 0.16), mats.blanco, [-1.09, 0.66, 0], [0, 0, -0.3])
  tramo(cuerpo, [-1.08, 0.7, 0], [-1.0, 0.78, 0], 0.012, mats.negro)

  // Parrilla de la caja
  for (const s of [1, -1]) {
    miembro(cuerpo, [[-1.16, 1.035, s * 0.16], [-0.9, 1.035, s * 0.16], [-0.6, 1.035, s * 0.16]], [0.011, 0.011, 0.011], mats.metal)
    miembro(cuerpo, [[-0.98, 1.03, s * 0.16], [-0.93, 0.97, s * 0.14], [-0.86, 0.88, s * 0.12]], [0.011, 0.011, 0.011], mats.metal)
  }
  for (const x of [-1.14, -0.88, -0.62]) tramo(cuerpo, [x, 1.035, -0.16], [x, 1.035, 0.16], 0.011, mats.metal)

  const caja = crearCaja(mats)
  const repartidor = crearRepartidor(mats)
  if (!separada) for (const g of [cuerpo, caja, repartidor, ...ruedas]) juntarEn(g)
  caja.position.set(-0.86, CAJA_Y, 0)
  cuerpo.add(caja, repartidor)
  moto.add(cuerpo, ...ruedas)

  return {
    grupo: moto,
    // Para escena/armado.js, que la arma pieza por pieza
    partes: { cuerpo, ruedas, caja, repartidor, faro: mats.faro },
    /** @param t segundos. @param distancia metros recorridos */
    mover(t, distancia) {
      for (const r of ruedas) r.rotation.z = -distancia / 0.365
      // El empedrado sacude las ruedas, la suspensión lo suaviza en el cuerpo y la caja y el repartidor van con retraso.
      const bache = (d) => Math.sin(d * 5.1) * 0.5 + Math.sin(d * 8.7 + 1) * 0.3 + Math.sin(d * 2.3 + 2) * 0.6
      ruedas[0].position.y = ALTO_RUEDA + Math.max(0, bache(distancia)) * 0.006
      ruedas[1].position.y = ALTO_RUEDA + Math.max(0, bache(distancia + 1.52)) * 0.006
      const [atras, frente] = [bache(distancia - 0.12), bache(distancia + 1.4)]
      cuerpo.position.y = (atras + frente) * 0.006
      cuerpo.rotation.z = (frente - atras) * 0.005 + Math.sin(t * 0.9) * 0.004
      caja.position.y = CAJA_Y + bache(distancia - 0.35) * 0.0045
      repartidor.position.y = bache(distancia - 0.45) * 0.004
      repartidor.rotation.z = Math.sin(t * 1.3) * 0.006
    },
  }
}
