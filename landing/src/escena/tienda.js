// Negocios: la cortina sube, se enciende el local y sale el primer pedido.
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, PointLight, SphereGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { crearMateriales, FRENTE, ponerMaceta, ponerTejas } from './calle.js'
import { COLOR, crearAzar, dibujarSimbolo, juntar, material, pieza, textura, tramo } from './comun.js'
import { crearEstudio, crearSombra, debajo, encuadrar } from './estudio.js'
import { crearConcha, crearFlor, crearJitomate, crearRefresco } from './objetos.js'
import { fase, frena, mezclar, rebote } from './ritmo.js'
import { acabado, barniz } from './superficies.js'

const [ANCHO, ALTO] = [5.6, 3.1]
const VANO = { a: 4, h: 2.15 }
// Sobre el mostrador: producto, x, y, tamaño
const MOSTRADOR = [[crearConcha, -1.35, 1.08, 0.42], [crearJitomate, -0.8, 1.11, 0.38], [crearRefresco, 0.95, 1.18, 0.5], [crearFlor, 1.4, 1.36, 0.55]]

function crearLocal(mats) {
  const g = new Group()
  const muro = acabado('muro', '#f4efe6')
  const zocalo = acabado('muro', '#0b74dc')
  const lado = (ANCHO - VANO.a) / 2
  for (const s of [1, -1]) {
    const x = s * (VANO.a / 2 + lado / 2)
    pieza(g, new BoxGeometry(lado, ALTO, 0.3), muro, [x, ALTO / 2, 0])
    pieza(g, new BoxGeometry(lado + 0.02, 0.6, 0.34), zocalo, [x, 0.3, 0])
    pieza(g, new BoxGeometry(0.3, ALTO, 2.6), muro, [s * (ANCHO / 2 - 0.15), ALTO / 2, -1.4])
  }
  pieza(g, new BoxGeometry(VANO.a, ALTO - VANO.h, 0.3), muro, [0, (ALTO + VANO.h) / 2, 0])
  pieza(g, new BoxGeometry(ANCHO, ALTO, 0.2), material('#ffd89a', { roughness: 1 }), [0, ALTO / 2, -2.6])
  pieza(g, new BoxGeometry(ANCHO, 0.1, 2.8), muro, [0, ALTO - 0.05, -1.4])
  pieza(g, new BoxGeometry(ANCHO, 0.04, 2.8), acabado('barro', '#d39a6a', { roughness: 0.6 }), [0, 0.02, -1.3])
  pieza(g, new RoundedBoxGeometry(ANCHO + 1.4, 0.24, 5.2, 3, 0.08), mats.banqueta, [0, -0.13, -0.5])
  const azar = crearAzar(31)
  const colores = [mats.teja, mats.azul, mats.ocre, mats.hoja, mats.blanco, mats.rosa]
  for (let r = 0; r < 3; r++) {
    const y = 0.95 + r * 0.58
    pieza(g, new BoxGeometry(4.6, 0.06, 0.42), mats.madera, [0, y, -2.28])
    for (let i = 0; i < 17; i++) {
      const alto = 0.22 + azar() * 0.16
      const forma = azar() > 0.45 ? new CylinderGeometry(0.085, 0.085, alto, 12) : new BoxGeometry(0.19, alto, 0.16)
      pieza(g, forma, colores[Math.floor(azar() * 6)], [-2.1 + i * 0.262, y + alto / 2 + 0.03, -2.22])
    }
  }
  pieza(g, new RoundedBoxGeometry(3.3, 0.86, 0.6, 3, 0.04), barniz('#0a2358'), [-0.1, 0.45, -0.75])
  pieza(g, new RoundedBoxGeometry(3.5, 0.08, 0.74, 3, 0.03), material('#ffffff', { roughness: 0.3 }), [-0.1, 0.92, -0.75])
  const frente = new Group()
  frente.position.z = -FRENTE + 0.18
  ponerTejas(frente, mats, { x: -ANCHO / 2, a: ANCHO, h: ALTO - 0.12 })
  for (const x of [-3.05, 3.05]) ponerMaceta(frente, mats, azar, x)
  g.add(frente)
  const listo = new Group()
  for (const { geometria, mat, sombra } of juntar(g)) pieza(listo, geometria, mat).castShadow = sombra
  return listo
}

function crearCortina() {
  const laminas = textura(16, 512, (c) => {
    for (let i = 0; i < 16; i++) {
      const d = c.createLinearGradient(0, i * 32, 0, i * 32 + 32)
      for (const [p, color] of [[0, '#5d6f93'], [0.2, '#dfe8f6'], [0.6, '#b3c1da'], [0.92, '#8496b8'], [1, '#44557a']]) d.addColorStop(p, color)
      c.fillStyle = d
      c.fillRect(0, i * 32, 16, 32)
    }
  }, [1, 1])
  const g = new Group()
  const hoja = pieza(g, new PlaneGeometry(VANO.a, VANO.h), material('#ffffff', { map: laminas, metalness: 0.35, roughness: 0.45 }))
  const filo = pieza(g, new RoundedBoxGeometry(VANO.a, 0.12, 0.1, 2, 0.03), material(COLOR.electrico, { roughness: 0.4 }))
  g.position.z = 0.02
  return {
    g,
    /** @param x 0 cerrada, 1 enrollada arriba */
    abrir(x) {
      const queda = Math.max(0.02, 1 - x)
      hoja.scale.y = laminas.repeat.y = queda
      hoja.position.y = VANO.h - (VANO.h * queda) / 2
      filo.position.y = VANO.h * (1 - queda) + 0.06
    },
  }
}

function crearToldo(mats) {
  const g = new Group()
  g.position.set(0, VANO.h + 0.12, 0.16)
  const franja = (VANO.a + 0.5) / 15
  const azul = acabado('tela', '#0a7af0')
  for (let i = 0; i < 15; i++) {
    const [x, mat] = [(i - 7) * franja, i % 2 ? mats.blanco : azul]
    pieza(g, new BoxGeometry(franja, 0.04, 1.15), mat, [x, 0, 0.575])
    pieza(g, new CylinderGeometry(franja / 2, franja / 2, 0.03, 16), mat, [x, -0.08, 1.14], [Math.PI / 2, 0, 0])
  }
  return g
}

function crearLetrero() {
  const dibujo = textura(1024, 200, (c, w, h) => {
    c.fillStyle = '#071f50'
    c.fillRect(0, 0, w, h)
    c.fillStyle = '#ffffff'
    c.font = '800 124px "Outfit Variable", sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText('TU NEGOCIO', w / 2, h / 2 + 8)
  })
  const g = new Group()
  const luz = new MeshBasicMaterial({ map: dibujo, toneMapped: false })
  const focos = material('#fff3d6', { emissive: '#ffc766', emissiveIntensity: 0 })
  pieza(g, new RoundedBoxGeometry(3.3, 0.72, 0.16, 3, 0.05), material('#ffffff', { roughness: 0.3 }))
  pieza(g, new PlaneGeometry(3.07, 0.6), luz, [0, 0, 0.085]).castShadow = false
  for (let i = 0; i < 9; i++) for (const s of [1, -1]) pieza(g, new SphereGeometry(0.045, 10, 8), focos, [-1.5 + i * 0.375, s * 0.42, 0.05])
  for (const x of [-1.2, 1.2]) tramo(g, [x, -0.3, -0.05], [x, -0.75, -0.4], 0.03, material('#131a2b'))
  g.position.set(0, ALTO + 0.62, 0.62)
  return { g, luz, focos }
}

function crearPedido() {
  const g = new Group()
  pieza(g, new RoundedBoxGeometry(0.72, 0.66, 0.6, 3, 0.05), material('#f7faff', { roughness: 0.5 }))
  pieza(g, new RoundedBoxGeometry(0.76, 0.13, 0.64, 3, 0.04), material(COLOR.electrico), [0, 0.32, 0])
  const logo = textura(256, 256, (c) => { c.scale(2.56, 2.56); dibujarSimbolo(c, '#071f50', '#0785f9') })
  pieza(g, new PlaneGeometry(0.46, 0.46), new MeshBasicMaterial({ map: logo, transparent: true, toneMapped: false }), [0.01, -0.05, 0.303]).castShadow = false
  return g
}

export function crear() {
  const { escena, camara } = crearEstudio({ alcance: 5.5, sol: 2.2 })
  const mats = crearMateriales()
  const cortina = crearCortina()
  const toldo = crearToldo(mats)
  const letrero = crearLetrero()
  const pedido = crearPedido()
  const interior = new PointLight('#ffcf8a', 0, 9, 1.4)
  interior.position.set(0, 2.3, -1.2)
  const adornos = MOSTRADOR.map(([hacer, x, y]) => {
    const g = hacer()
    g.position.set(x, y, -0.62)
    escena.add(g)
    return g
  })
  const sombra = crearSombra(10.5, 8, 0.42)
  sombra.position.y = -0.26
  escena.add(crearLocal(mats), cortina.g, toldo, letrero.g, pedido, interior, sombra)

  return {
    escena,
    camara,
    ambiente: false,
    encuadre(w, h, p, giro, arriba = 0) {
      const cerca = fase(p, 0.2, 1)
      encuadrar(camara, w, h, {
        centro: [0, 1.85, 0], az: mezclar(-0.62, -0.26, fase(p, 0, 1, frena)) + giro.x * 0.3, el: mezclar(0.2, 0.11, cerca) + giro.y * 0.1,
        alto: mezclar(5.4, 4.9, cerca), ancho: mezclar(8.2, 8, cerca),
        zona: w / h < 1 ? debajo({ x: 0.02, y: 0.42, w: 0.96, h: 0.54 }, arriba) : { x: 0.44, y: 0.12, w: 0.54, h: 0.82 },
      })
    },
    avanzar(p) {
      cortina.abrir(fase(p, 0.1, 0.5))
      const prende = fase(p, 0.36, 0.5)
      const brillo = prende > 0.3 && prende < 0.5 ? 0.25 : prende // parpadea una vez, como un tubo al encender
      letrero.luz.color.setScalar(mezclar(0.42, 1, brillo))
      letrero.focos.emissiveIntensity = brillo * 3
      interior.intensity = fase(p, 0.14, 0.5) * 16
      toldo.rotation.x = mezclar(1.42, 0.36, fase(p, 0.42, 0.68, rebote))
      for (const [i, a] of adornos.entries()) a.scale.setScalar(MOSTRADOR[i][3] * Math.max(0.001, fase(p, 0.5 + i * 0.04, 0.64 + i * 0.04, rebote)))
      const sale = fase(p, 0.72, 0.95)
      pedido.position.set(0.1, mezclar(1.3, 0.36, sale) + Math.sin(sale * Math.PI) * 0.75, mezclar(-0.7, 1.25, sale))
      pedido.rotation.y = -0.5 * sale
      pedido.scale.setScalar(Math.max(0.001, fase(p, 0.62, 0.74, rebote)) * mezclar(0.85, 1.15, sale))
    },
  }
}
