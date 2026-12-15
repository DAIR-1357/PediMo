// Confianza: los rodillos giran hasta la clave de ejemplo y el candado abre.
import { CatmullRomCurve3, CylinderGeometry, Group, TorusGeometry, TubeGeometry, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { COLOR, material, pieza, textura } from './comun.js'
import { barniz } from './superficies.js'
import { crearEstudio, crearSombra, encuadrar } from './estudio.js'
import { fase, frena, mezclar, rebote } from './ritmo.js'

const CLAVE = [4, 8, 2, 7]
const PASO = (Math.PI * 2) / 10

function crearNumeros() {
  return textura(2560, 256, (c) => {
    c.fillStyle = '#ffffff'
    c.fillRect(0, 0, 2560, 256)
    c.font = '750 205px "Outfit Variable", sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (let i = 0; i < 10; i++) {
      c.save()
      c.fillStyle = '#071f50'
      c.translate(i * 256 + 128, 128)
      c.rotate(-Math.PI / 2)
      c.fillText(String(i), 0, 12)
      c.restore()
      c.fillStyle = '#c5d3ea'
      c.fillRect(i * 256 - 3, 0, 6, 256)
    }
  })
}

function crearRodillo(numeros, orilla) {
  const r = new Group()
  // El cilindro se acuesta sobre el eje x y el 0 queda al frente.
  pieza(r, new CylinderGeometry(0.46, 0.46, 0.43, 60, 1, true).rotateY(-Math.PI / 10).rotateZ(-Math.PI / 2), numeros)
  for (const s of [1, -1]) pieza(r, new CylinderGeometry(0.47, 0.47, 0.02, 60), orilla, [s * 0.215, 0, 0], [0, 0, Math.PI / 2])
  return r
}

export function crear() {
  const { escena, camara } = crearEstudio({ alcance: 3.6 })
  const candado = new Group()
  const metal = material('#dfe8f6', { metalness: 1, roughness: 0.16 })
  pieza(candado, new RoundedBoxGeometry(2.7, 2.1, 0.86, 8, 0.3), barniz(COLOR.electrico), [0, 1.05, 0])
  for (const x of [-0.78, 0.78]) pieza(candado, new TorusGeometry(0.17, 0.035, 12, 36), metal, [x, 2.1, 0], [Math.PI / 2, 0, 0])
  pieza(candado, new RoundedBoxGeometry(2.36, 1.02, 0.05, 5, 0.12), metal, [0, 1.05, 0.415])
  pieza(candado, new RoundedBoxGeometry(2.26, 0.92, 0.06, 5, 0.1), material('#071f50', { roughness: 0.5 }), [0, 1.05, 0.42])
  const numeros = material('#ffffff', { map: crearNumeros(), roughness: 0.4 })
  const rodillos = CLAVE.map((_, i) => {
    const r = crearRodillo(numeros, metal)
    r.position.set(-0.78 + i * 0.52, 1.05, 0.12)
    candado.add(r)
    return r
  })

  const arco = new Group()
  const vuelta = Array.from({ length: 13 }, (_, i) => Math.PI * (1 - i / 12)).map((a) => [0.78 + Math.cos(a) * 0.78, 0.56 + Math.sin(a) * 0.78])
  const curva = new CatmullRomCurve3([[0, -0.5], [0, 0], [0, 0.35], ...vuelta, [1.56, 0.35], [1.56, 0]].map(([x, y]) => new Vector3(x, y, 0)))
  pieza(arco, new TubeGeometry(curva, 120, 0.15, 28), metal)
  pieza(arco, new CylinderGeometry(0.15, 0.15, 0.02, 20), metal, [1.56, 0, 0])
  arco.position.set(-0.78, 2.02, 0)
  candado.add(arco)
  escena.add(candado, crearSombra(5, 3.6, 0.36))

  return {
    escena,
    camara,
    ambiente: false,
    encuadre(w, h, p, giro) {
      encuadrar(camara, w, h, { centro: [0.1, 1.95, 0], az: mezclar(-0.75, -0.2, fase(p, 0, 0.8, frena)) + giro.x * 0.5, el: 0.1 + giro.y * 0.25, alto: 4.8, ancho: 3.9 })
    },
    avanzar(p) {
      for (const [i, r] of rodillos.entries()) {
        const falta = 1 - fase(p, 0.08 + i * 0.1, 0.46 + i * 0.1, rebote)
        r.rotation.x = -(CLAVE[i] + (i % 2 ? 13 : 10) * falta) * PASO
      }
      arco.position.y = 2.02 + fase(p, 0.8, 0.95, rebote) * 0.42
      arco.rotation.y = -fase(p, 0.86, 1) * 0.75
      candado.position.y = Math.sin(fase(p, 0.78, 0.95) * Math.PI) * 0.12
    },
  }
}
