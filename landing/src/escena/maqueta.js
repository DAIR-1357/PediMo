// "Cómo funciona": maqueta de la comunidad. La cámara sigue el pedido del negocio a la casa.
import {
  BoxGeometry, ConeGeometry, CurvePath, CylinderGeometry, ExtrudeGeometry, Group, LineCurve3, Mesh, PlaneGeometry, QuadraticBezierCurve3, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { crearEmpedrado, crearMateriales, crearPapelPicado, FRENTE, ponerCasa, ponerFarol, ponerFollaje, ponerMaceta, soplar } from './calle.js'
import { COLOR, crearAzar, juntar, material, pieza, tramo } from './comun.js'
import { crearEstudio, crearSombra, encuadrar } from './estudio.js'
import { crearMoto } from './moto.js'
import { fase, mezclar, rebote } from './ritmo.js'
import { acabado } from './superficies.js'

const [ANCHO, FONDO] = [25, 19]
const CENTRO_Z = 2.6
// `z` es donde queda la fachada de cada fila.
const FILAS = [
  { z: -1.5, casas: [
    { x: -11, a: 4.6, h: 2.8, muro: 'cal', zocalo: '#b5483a', techo: 'teja', letrero: 'LA ESQUINA', toldo: '#0785f9' },
    { x: -6.4, a: 3.6, h: 3.5, muro: 'rosa', zocalo: '#8f3b34', techo: 'azotea' },
    { x: -2.8, a: 4.4, h: 2.6, muro: 'ocre', zocalo: '#9c4f2c', techo: 'teja' },
  ] },
  { z: 6.4, casas: [
    { x: -5.4, a: 3.9, h: 2.5, muro: 'cal', zocalo: '#2a5fa8', techo: 'teja' },
    { x: -1.5, a: 4.6, h: 2.8, muro: 'azul', zocalo: '#153f7d', techo: 'teja' },
  ] },
]
const ARBOLES = [[10.8, -3.6, 1.2], [9, -4.8, 1], [10.9, 4.6, 1.1], [10.8, 10.6, 0.9], [4.7, 4.4, 1.05], [1.9, -5.4, 1.1], [-5, -5.6, 1.2]]
const MAGUEYES = [[-10.4, 3.6, 1], [-8.6, 4.8, 1.25], [-6.9, 3.4, 0.8], [-10.7, 6, 1.1], [-7.4, 6.2, 0.9], [-9.2, 10.9, 1], [-4, 11.1, 0.8], [3, 11.2, 0.9], [2.6, 3.4, 0.8]]
const LOMAS = [[-9.5, -6, 2.1], [-2, -6.4, 1.7], [7.5, -6, 2.2], [11, -6.2, 1.4]]
const CLIENTE = [0.75, 0.08, 7.15]

function crearRuta() {
  const v = (x, z) => new Vector3(x, 0.1, z)
  const ruta = new CurvePath()
  ruta.add(new LineCurve3(v(-9, 0.75), v(5.6, 0.75)))
  ruta.add(new QuadraticBezierCurve3(v(5.6, 0.75), v(7.8, 0.75), v(7.8, 2.95)))
  ruta.add(new LineCurve3(v(7.8, 2.95), v(7.8, 6.4)))
  ruta.add(new QuadraticBezierCurve3(v(7.8, 6.4), v(7.8, 8.6), v(5.6, 8.6)))
  ruta.add(new LineCurve3(v(5.6, 8.6), v(2.6, 8.6)))
  return ruta
}

function crearBase() {
  const [x, z, r] = [ANCHO / 2, FONDO / 2, 2.4]
  const f = new Shape()
  f.moveTo(-x + r, -z).lineTo(x - r, -z)
  f.quadraticCurveTo(x, -z, x, -z + r).lineTo(x, z - r)
  f.quadraticCurveTo(x, z, x - r, z).lineTo(-x + r, z)
  f.quadraticCurveTo(-x, z, -x, z - r).lineTo(-x, -z + r)
  f.quadraticCurveTo(-x, -z, -x + r, -z)
  const capa = (alto, bisel) => new ExtrudeGeometry(f, { depth: alto, bevelSize: bisel, bevelThickness: bisel, bevelSegments: 4, curveSegments: 16 }).rotateX(-Math.PI / 2)
  const g = new Group()
  pieza(g, capa(0.5, 0.1), acabado('hoja', '#93b565', { roughness: 1 }), [0, -0.62, CENTRO_Z])
  pieza(g, capa(0.9, 0.12), material(COLOR.marino, { roughness: 0.6 }), [0, -1.66, CENTRO_Z])
  return g
}

function ponerCalles(g) {
  for (const [a, f, x, z, alto] of [[ANCHO + 0.1, 2.9, 0, 0.85, 0.02], [2.9, 9.2, 7.8, 4.7, 0.026], [ANCHO + 0.1, 2.9, 0, 8.6, 0.032]]) {
    const m = pieza(g, new PlaneGeometry(a, f), material('#ffffff', { ...crearEmpedrado([a / 2.6, f / 2.6]), bumpScale: 5, roughness: 0.95 }), [x, alto, z], [-Math.PI / 2, 0, 0])
    m.castShadow = false
  }
}

function ponerCapilla(g, mats, x, z) {
  pieza(g, new BoxGeometry(3.6, 3.4, 4.2), mats.cal, [x, 1.75, z - 2.1])
  pieza(g, new BoxGeometry(3.7, 0.5, 0.08), material('#2a5fa8'), [x, 0.35, z + 0.01])
  pieza(g, new CylinderGeometry(1.15, 1.15, 0.2, 30), mats.cal, [x, 3.45, z - 0.1], [Math.PI / 2, 0, 0])
  pieza(g, new SphereGeometry(1.25, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), mats.teja, [x, 3.42, z - 2.6])
  for (const s of [1, -1]) {
    pieza(g, new BoxGeometry(1, 4.5, 1), mats.cal, [x + s * 1.75, 2.3, z - 0.3])
    pieza(g, new BoxGeometry(0.46, 0.74, 1.04), mats.hierro, [x + s * 1.75, 3.8, z - 0.3])
    pieza(g, new SphereGeometry(0.52, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mats.teja, [x + s * 1.75, 4.55, z - 0.3])
    pieza(g, new SphereGeometry(0.1, 10, 8), mats.foco, [x + s * 1.75, 5.12, z - 0.3])
  }
  pieza(g, new BoxGeometry(1.3, 1.9, 0.1), mats.madera, [x, 1.05, z + 0.02])
  pieza(g, new CylinderGeometry(0.65, 0.65, 0.1, 24), mats.madera, [x, 2, z + 0.02], [Math.PI / 2, 0, 0])
  pieza(g, new CylinderGeometry(0.34, 0.34, 0.1, 24), mats.luz, [x, 3.4, z + 0.02], [Math.PI / 2, 0, 0])
  for (const [a, h, y] of [[0.07, 0.6, 4.9], [0.36, 0.07, 5]]) pieza(g, new BoxGeometry(a, h, 0.07), mats.hierro, [x, y, z - 2.6])
}

function ponerArbol(g, mats, azar, x, z, t) {
  tramo(g, [x, 0, z], [x + 0.08, 1.5 * t, z], 0.13 * t, mats.madera)
  for (let i = 0; i < 7; i++) {
    const [a, r] = [azar() * 6.3, azar() * 0.62 * t]
    ponerFollaje(g, mats, azar, [x + Math.cos(a) * r, (1.8 + azar() * 0.75) * t, z + Math.sin(a) * r], (0.46 + azar() * 0.22) * t, { hojas: 300, tam: 0.11 })
  }
}

function ponerMaguey(g, mat, x, z, t) {
  for (let i = 0; i < 15; i++) {
    const [a, abre] = [i * 2.4, 0.2 + (i / 15) * 0.85]
    const largo = (1.05 - i * 0.025) * t
    const hoja = new ConeGeometry(0.1 * t, largo, 7).translate(0, largo / 2, 0).rotateZ(-abre).rotateY(a)
    pieza(g, hoja, mat, [x, -0.02, z])
  }
}

/** Todo lo que no se mueve, en pocas mallas. */
function crearComunidad() {
  const azar = crearAzar(8)
  const mats = crearMateriales()
  const modelo = new Group()
  for (const { z, casas } of FILAS) {
    const fila = new Group()
    fila.position.set(0, -0.1, z - FRENTE)
    for (const casa of casas) ponerCasa(fila, mats, casa)
    const [x0, x1] = [casas[0].x, casas.at(-1).x + casas.at(-1).a]
    pieza(fila, new BoxGeometry(x1 - x0 + 0.5, 0.2, 0.9), mats.banqueta, [(x0 + x1) / 2, 0.06, FRENTE + 0.42])
    for (const c of casas.slice(1)) ponerMaceta(fila, mats, azar, c.x + 0.08)
    modelo.add(fila)
  }
  ponerCapilla(modelo, mats, 4.6, -1.7)
  for (const [x, z, t] of ARBOLES) ponerArbol(modelo, mats, azar, x, z, t)
  const penca = material('#4f9a86', { roughness: 0.8 })
  for (const [x, z, t] of MAGUEYES) ponerMaguey(modelo, penca, x, z, t)
  for (const [x, z] of [[3.9, 2.9], [-5.3, 2.95], [5.9, 6.6]]) {
    const farol = new Group()
    farol.position.set(x, -0.1, z + 1.85)
    ponerFarol(farol, mats, 0)
    modelo.add(farol)
  }
  for (const [x, z, r] of LOMAS) pieza(modelo, new SphereGeometry(r, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), mats.verde, [x, -0.05, z]).scale.y = 0.62
  const g = new Group()
  for (const { geometria, mat, sombra } of juntar(modelo)) pieza(g, geometria, mat).castShadow = sombra
  const papeles = new Group()
  papeles.add(...crearPapelPicado())
  papeles.scale.x = 0.34
  papeles.position.set(-5.6, 0.05, 3.4)
  g.add(papeles, crearBase())
  ponerCalles(g)
  return g
}

function crearCliente() {
  const g = new Group()
  const ropa = acabado('tela', '#f08a2c')
  const piel = material('#b97a56', { roughness: 0.7 })
  const azul = material('#27324d', { roughness: 0.95 })
  tramo(g, [0, 0.82, 0], [0, 1.22, 0], 0.17, ropa)
  for (const s of [1, -1]) tramo(g, [s * 0.09, 0.12, 0], [s * 0.09, 0.7, 0], 0.075, azul)
  pieza(g, new SphereGeometry(0.16, 20, 16), piel, [0, 1.58, 0])
  pieza(g, new SphereGeometry(0.172, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), material('#2a1a14', { roughness: 1 }), [0, 1.6, -0.02], [-0.25, 0, 0])
  tramo(g, [-0.2, 1.22, 0], [-0.28, 0.85, 0.05], 0.05, ropa)
  const brazo = new Group()
  brazo.position.set(0.2, 1.22, 0)
  tramo(brazo, [0, 0, 0], [0.16, 0.36, 0.05], 0.05, ropa)
  pieza(brazo, new SphereGeometry(0.06, 12, 8), piel, [0.19, 0.44, 0.06])
  g.add(brazo)
  g.position.set(...CLIENTE)
  g.rotation.y = 0.35
  return { g, brazo }
}

function crearMarcador(color, x, z) {
  const g = new Group()
  const mat = material(color, { roughness: 0.3, emissive: color, emissiveIntensity: 0.25 })
  pieza(g, new SphereGeometry(0.52, 28, 20), mat, [0, 1.25, 0])
  pieza(g, new ConeGeometry(0.44, 0.95, 28), mat, [0, 0.55, 0], [Math.PI, 0, 0])
  pieza(g, new SphereGeometry(0.24, 20, 14), material('#ffffff', { roughness: 0.4 }), [0, 1.25, 0.34])
  g.position.set(x, 4, z)
  return g
}

// Un cuadro por momento: avance, hacia dónde mira (null: a la moto), giro, elevación y metros que caben.
const TOMAS = [
  { p: 0, c: [0, 0.6, 2.6], az: 0.3, el: 0.62, alto: 17, ancho: 26 },
  { p: 0.14, c: [-7.8, 2.4, -0.6], az: 0.28, el: 0.34, alto: 8.4, ancho: 9.4 },
  { p: 0.36, c: [-8.5, 2.4, -0.4], az: -0.1, el: 0.22, alto: 7.4, ancho: 7.4 },
  { p: 0.5, c: null, az: 0.1, el: 0.82, alto: 9.6, ancho: 12 },
  { p: 0.64, c: null, az: 0.3, el: 0.78, alto: 9.6, ancho: 12 },
  { p: 0.76, c: null, az: 0.42, el: 0.44, alto: 8.8, ancho: 10.5 },
  { p: 0.93, c: [1.3, 2.4, 7], az: 0.2, el: 0.28, alto: 7.8, ancho: 8 },
  { p: 1, c: [1.3, 2.4, 7], az: 0.14, el: 0.26, alto: 7.6, ancho: 7.8 },
]

export function crear() {
  const { escena, camara } = crearEstudio({ alcance: 15, sol: 2.7 })
  const sombra = crearSombra(34, 27, 0.4)
  sombra.position.set(0, -1.8, CENTRO_Z)
  const ruta = crearRuta()
  const largo = ruta.getLength()
  const azul = material(COLOR.electrico, { emissive: COLOR.electrico, emissiveIntensity: 0.7 })
  const linea = new Mesh(new TubeGeometry(ruta, 260, 0.1, 8), azul)
  linea.scale.y = 0.5
  const puntos = linea.geometry.index.count
  const moto = crearMoto()
  const cliente = crearCliente()
  const marcas = [crearMarcador(COLOR.electrico, -9.2, -1.6), crearMarcador('#ff5a36', 0.8, 5.4)]
  const aro = new Mesh(new TorusGeometry(0.85, 0.06, 10, 48), azul)
  aro.rotation.x = -Math.PI / 2
  const paquete = new Group()
  pieza(paquete, new RoundedBoxGeometry(0.46, 0.5, 0.36, 3, 0.04), material('#d9a566', { roughness: 0.9 }))
  pieza(paquete, new BoxGeometry(0.47, 0.12, 0.37), azul)
  escena.add(crearComunidad(), sombra, linea, moto.grupo, cliente.g, ...marcas, aro, paquete)

  const [donde, rumbo] = [new Vector3(), new Vector3()]
  const mira = [0, 0, 0]
  const punto = (toma, n) => (toma.c ? toma.c[n] : [donde.x * 0.82, 0.9, donde.z][n])

  return {
    escena,
    camara,
    ambiente: true,
    encuadre(w, h, p, giro) {
      const i = Math.max(1, TOMAS.findIndex((k) => k.p >= p))
      const [a, b] = [TOMAS[i - 1], TOMAS[i]]
      const q = fase(p, a.p, b.p)
      for (let n = 0; n < 3; n++) mira[n] = mezclar(punto(a, n), punto(b, n), q)
      const v = (campo) => mezclar(a[campo], b[campo], q)
      const angosta = matchMedia('(max-width: 820px)').matches // el teléfono va a la derecha en vez de a la izquierda
      encuadrar(camara, w, h, {
        centro: mira, az: v('az') + giro.x * 0.2, el: v('el') + giro.y * 0.08, alto: v('alto'), ancho: v('ancho'),
        zona: angosta ? { x: 0, y: 0.06, w: 0.78, h: 0.9 } : { x: 0.25, y: 0.05, w: 0.74, h: 0.9 },
      })
    },
    avanzar(p, t) {
      const s = fase(p, 0.44, 0.84)
      ruta.getPointAt(s, donde)
      ruta.getTangentAt(s, rumbo)
      moto.grupo.position.set(donde.x, 0.03, donde.z)
      moto.grupo.rotation.y = Math.atan2(-rumbo.z, rumbo.x)
      moto.mover(t, s * largo)
      soplar(t)
      linea.geometry.setDrawRange(0, Math.floor((puntos * s) / 48) * 48)
      for (const [i, m] of marcas.entries()) {
        m.scale.setScalar(Math.max(0.001, i ? fase(p, 0.38, 0.5, rebote) : fase(p, 0.05, 0.15, rebote)))
        m.position.y = 3.95 + Math.sin(t * 2 + i) * 0.12
      }
      const meta = p > 0.88 ? cliente.g.position : donde
      aro.position.set(meta.x, 0.14, meta.z)
      aro.scale.setScalar(0.5 + ((t * 0.6) % 1) * 1.1)
      aro.visible = p > 0.44
      // El paquete sale del negocio a la moto y, al llegar, va a las manos del cliente.
      const sube = fase(p, 0.36, 0.44)
      const entrega = fase(p, 0.86, 0.94)
      paquete.visible = (p > 0.2 && sube < 1) || entrega > 0
      if (entrega > 0) paquete.position.set(mezclar(donde.x + 0.8, 0.95, entrega), mezclar(1.4, 1.05, entrega) + Math.sin(entrega * Math.PI) * 0.8, mezclar(donde.z, 7.5, entrega))
      else paquete.position.set(mezclar(-9.3, donde.x - 0.86, sube), mezclar(0.45, 1.6, sube) + Math.sin(sube * Math.PI) * 0.6, mezclar(-0.75, donde.z, sube))
      paquete.scale.setScalar(entrega > 0 ? 1 : Math.max(0.001, fase(p, 0.2, 0.28, rebote)))
      cliente.brazo.rotation.z = Math.sin(t * 6) * 0.25 * fase(p, 0.8, 0.9)
    },
  }
}
