// Cierre: entran las líneas de velocidad y se dibuja la P. Son los mismos trazos del símbolo, en relieve.
import { CubicBezierCurve3, CurvePath, Group, LineCurve3, SphereGeometry, TubeGeometry, Vector3 } from 'three'
import { pieza, tramo } from './comun.js'
import { barniz } from './superficies.js'
import { crearEstudio, encuadrar } from './estudio.js'
import { fase, frena, mezclar } from './ritmo.js'

const v = (x, y) => new Vector3((x - 55) / 22, (51 - y) / 22, 0)
const GROSOR = 6.5 / 22
const LINEAS = [[26, 50, 40], [15, 42, 51], [23, 38, 62]]

export function crear() {
  const { escena, camara } = crearEstudio({ alcance: 4, sol: 2 })
  const logo = new Group()
  const blanco = barniz('#ffffff', { metalness: 0 })
  const celeste = barniz('#7cc0ff', { metalness: 0 })
  const lineas = LINEAS.map(([a, b, y]) => {
    const g = new Group()
    tramo(g, v(a, y).toArray(), v(b, y).toArray(), 3.75 / 22, celeste)
    logo.add(g)
    return g
  })
  const trazo = new CurvePath()
  trazo.add(new LineCurve3(v(45, 25), v(68, 25)))
  trazo.add(new CubicBezierCurve3(v(68, 25), v(83, 25), v(87, 33), v(84, 42)))
  trazo.add(new CubicBezierCurve3(v(84, 42), v(81, 53), v(73, 57), v(62, 57)))
  trazo.add(new LineCurve3(v(62, 57), v(52, 57)))
  const esfera = new SphereGeometry(GROSOR, 28, 20)
  const partes = [[trazo, 160, 0.22, 0.68], [new LineCurve3(v(52, 57), v(44, 80)), 40, 0.66, 0.82]].map(([curva, n, a, b]) => {
    const tubo = pieza(logo, new TubeGeometry(curva, n, GROSOR, 28), blanco)
    const punta = pieza(logo, esfera, blanco)
    const inicio = pieza(logo, esfera, blanco, curva.getPointAt(0).toArray())
    return { curva, tubo, punta, inicio, a, b, n, total: tubo.geometry.index.count }
  })
  escena.add(logo)

  return {
    escena,
    camara,
    ambiente: false,
    encuadre(w, h, p, giro) {
      encuadrar(camara, w, h, { centro: [0, 0, 0], az: mezclar(-0.9, -0.28, fase(p, 0, 1, frena)) + giro.x * 0.6, el: 0.08 + giro.y * 0.3, alto: 3.7, ancho: 4.8 })
    },
    avanzar(p) {
      for (const [i, g] of lineas.entries()) {
        const entra = fase(p, 0.02 + i * 0.07, 0.32 + i * 0.07, frena)
        g.position.x = (entra - 1) * 5
        g.visible = entra > 0
      }
      for (const { curva, tubo, punta, inicio, a, b, n, total } of partes) {
        const q = Math.round(fase(p, a, b) * n) / n
        tubo.geometry.setDrawRange(0, total * q)
        tubo.visible = punta.visible = inicio.visible = q > 0
        curva.getPointAt(q, punta.position)
      }
    },
  }
}
