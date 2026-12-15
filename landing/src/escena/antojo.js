// "¿Qué se te antoja?": los productos flotan alrededor de la caja y caen dentro conforme se baja.
import { Vector3 } from 'three'
import { crearEstudio, crearSombra, debajo, encuadrar } from './estudio.js'
import { crearCajaAbierta, crearConcha, crearFlor, crearJitomate, crearMedicina, crearRefresco, crearTaco } from './objetos.js'
import { fase, frena, mezclar, rebote, suave } from './ritmo.js'

// En reposo: posición, giro y tamaño. Van en el orden en que caen.
const COSAS = [
  [crearTaco, [-2.9, 1.5, 0.5], [0.35, -0.5, 0.15], 1.35],
  [crearJitomate, [2.35, 2.75, -0.1], [0.3, 0, -0.2], 1.05],
  [crearRefresco, [3.1, 0.85, 0.5], [0.1, 0.1, -0.16], 1.15],
  [crearConcha, [-2.15, 3.05, -0.2], [0.75, 0.3, 0.1], 1.15],
  [crearMedicina, [-4.5, 2.6, -0.4], [0.15, 0.45, 0.12], 1.1],
  [crearFlor, [4.5, 2.35, -0.3], [0, -0.3, -0.18], 1.3],
]
const EN_ANGOSTO = [[-1.5, 2.45, 0.5], [1.35, 2.5, 0.2], [1.6, 3.7, 0], [-0.2, 3.1, 0], [-1.5, 3.75, -0.2], [0.3, 4.3, -0.3]]
const CAE = 0.3 // cuánto del recorrido tarda cada uno

export function crear() {
  const { escena, camara } = crearEstudio({ alcance: 6 })
  const { grupo, tapa, alto } = crearCajaAbierta()
  escena.add(grupo, crearSombra(5.2, 4.4, 0.34))
  const cosas = COSAS.map(([hacer, lugar, giro, tam], i) => {
    const g = hacer()
    escena.add(g)
    return { g, ancho: new Vector3(...lugar), angosto: new Vector3(...EN_ANGOSTO[i]), giro, tam, inicio: 0.06 + i * 0.1 }
  })
  let angosta = false

  return {
    escena,
    camara,
    ambiente: true,
    encuadre(w, h, p, giro, arriba = 0) {
      angosta = w / h < 0.9
      const cerca = fase(p, 0.55, 1)
      encuadrar(camara, w, h, {
        centro: [0, mezclar(angosta ? 2.3 : 1.95, 1.05, cerca), 0], az: giro.x * 0.35, el: mezclar(0.3, 0.36, cerca) + giro.y * 0.15,
        alto: mezclar(angosta ? 4.8 : 4.3, 2.9, cerca), ancho: mezclar(angosta ? 4.6 : 10.4, 3.4, cerca),
        zona: angosta ? debajo({ x: 0, y: 0.3, w: 1, h: 0.66 }, arriba) : { x: 0.04, y: 0.31, w: 0.92, h: 0.65 },
      })
    },
    avanzar(p, t) {
      let golpe = 0
      let ladeo = 0
      for (const [i, c] of cosas.entries()) {
        const q = fase(p, c.inicio, c.inicio + CAE, (x) => x)
        const desde = angosta ? c.angosto : c.ancho
        const flota = 1 - fase(q, 0, 0.3)
        // Primero viaja en arco hasta quedar sobre la caja; después cae.
        const ir = fase(q, 0, 0.66, suave)
        const caer = fase(q, 0.58, 1, (x) => x * x)
        c.g.position.set(
          mezclar(desde.x, (i % 3 - 1) * 0.28, ir) + Math.sin(t * 0.7 + i * 2) * 0.07 * flota,
          mezclar(mezclar(desde.y, alto + 1.5, ir) + Math.sin(ir * Math.PI) * 0.5, 0.62, caer) + Math.sin(t * 1.1 + i * 1.7) * 0.1 * flota,
          mezclar(desde.z, (i % 2 - 0.5) * 0.24, ir),
        )
        c.g.rotation.set(c.giro[0] + ir * 1.2, c.giro[1] + Math.sin(t * 0.5 + i) * 0.2 * flota + ir * 2.4, c.giro[2] + Math.sin(t * 0.8 + i) * 0.06 * flota)
        c.g.scale.setScalar((angosta ? 0.78 : 1) * mezclar(c.tam, 0.72, ir))
        c.g.visible = q < 1
        golpe = Math.max(golpe, 1 - Math.abs(q - 0.97) / 0.09)
        // Cada golpe deja la caja meciéndose un momento
        const pasado = p - c.inicio - CAE * 0.97
        if (pasado > 0) ladeo += Math.sin(pasado * 110) * Math.exp(-pasado * 42) * (i % 2 ? 0.035 : -0.035)
      }
      grupo.rotation.z = ladeo
      const aplasta = golpe * 0.05
      grupo.scale.set(1 + aplasta, 1 - aplasta, 1 + aplasta)
      grupo.rotation.y = mezclar(-0.5, -0.24, fase(p, 0, 1, frena))
      tapa.rotation.x = -mezclar(1.95, 0, fase(p, 0.86, 0.99, rebote))
    },
  }
}
