// Repartidores: la moto se arma pieza por pieza, llega el repartidor y se enciende el faro.
import { Box3, ConeGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, TorusGeometry, Vector3 } from 'three'
import { COLOR, crearAzar, material, pieza, textura } from './comun.js'
import { crearEstudio, crearSombra, debajo, encuadrar } from './estudio.js'
import { crearMoto } from './moto.js'
import { fase, frena, mezclar, rebote } from './ritmo.js'

const CENTRO = new Vector3(0, 0.75, 0)

export function crear() {
  const { escena, camara } = crearEstudio({ alcance: 3.4, sol: 2.8 })
  const moto = crearMoto({ separada: true })
  const { cuerpo, ruedas, caja, repartidor, faro } = moto.partes
  const azar = crearAzar(12)

  const piezas = cuerpo.children.filter((m) => m !== caja && m !== repartidor).map((m, i, lista) => {
    const hacia = new Box3().setFromObject(m).getCenter(new Vector3()).sub(CENTRO)
    hacia.z += (azar() - 0.5) * 1.1
    hacia.y += 0.25
    return {
      m,
      lugar: m.position.clone(),
      giro: m.quaternion.clone(),
      lejos: hacia.normalize().multiplyScalar(0.95 + azar() * 0.6),
      vuelta: [(azar() - 0.5) * 2.4, (azar() - 0.5) * 2.4],
      inicio: 0.06 + (i / lista.length) * 0.3,
    }
  })

  const plato = new Group()
  pieza(plato, new CylinderGeometry(1.75, 1.85, 0.16, 72), material('#f4f8ff', { roughness: 0.35 }), [0, -0.09, 0])
  const aro = new Mesh(new TorusGeometry(1.79, 0.028, 10, 96), material(COLOR.electrico, { emissive: COLOR.electrico, emissiveIntensity: 1.6 }))
  aro.rotation.x = Math.PI / 2
  aro.position.y = -0.02
  plato.add(aro)

  const brillo = textura(8, 256, (c) => {
    const d = c.createLinearGradient(0, 0, 0, 256)
    d.addColorStop(0, 'rgba(255,220,140,.85)')
    d.addColorStop(1, 'rgba(255,220,140,0)')
    c.fillStyle = d
    c.fillRect(0, 0, 8, 256)
  })
  const haz = new Mesh(new ConeGeometry(0.5, 1.7, 40, 1, true), new MeshBasicMaterial({ map: brillo, transparent: true, depthWrite: false, side: DoubleSide, opacity: 0 }))
  haz.rotation.z = Math.PI / 2 - 0.12
  haz.position.set(1.52, 0.93, 0)
  moto.grupo.add(haz)

  const giratorio = new Group()
  giratorio.add(moto.grupo, plato)
  const sombra = crearSombra(5.4, 5.4, 0.5)
  sombra.position.y = -0.18
  escena.add(giratorio, sombra)

  return {
    escena,
    camara,
    ambiente: false,
    encuadre(w, h, p, giro, arriba = 0) {
      const angosta = w / h < 1
      const llega = fase(p, 0.1, 0.75)
      encuadrar(camara, w, h, {
        centro: [0, mezclar(0.95, 1, llega), 0], az: giro.x * 0.35, el: mezclar(0.3, 0.14, llega) + giro.y * 0.12,
        alto: mezclar(3.5, 2.75, llega), ancho: mezclar(4.6, 3.9, llega),
        zona: angosta ? debajo({ x: 0.02, y: 0.36, w: 0.96, h: 0.6 }, arriba) : { x: 0.01, y: 0.13, w: 0.5, h: 0.82 },
      })
    },
    avanzar(p) {
      for (const { m, lugar, giro, lejos, vuelta, inicio } of piezas) {
        const falta = 1 - fase(p, inicio, inicio + 0.24, frena)
        m.position.copy(lugar).addScaledVector(lejos, falta)
        m.quaternion.copy(giro)
        m.rotateX(vuelta[0] * falta)
        m.rotateY(vuelta[1] * falta)
      }
      for (const [i, r] of ruedas.entries()) {
        const falta = 1 - fase(p, 0.1 + i * 0.08, 0.5 + i * 0.08, frena)
        r.position.x = [-0.72, 0.8][i] + (i ? 1.2 : -1.2) * falta
        r.rotation.z = falta * (i ? -4 : 4)
      }
      repartidor.position.y = (1 - fase(p, 0.58, 0.76, rebote)) * 1.5
      repartidor.scale.setScalar(Math.max(0.001, fase(p, 0.56, 0.64)))
      caja.position.y = 1.37 + (1 - fase(p, 0.7, 0.86, rebote)) * 1.5
      caja.scale.setScalar(Math.max(0.001, fase(p, 0.68, 0.76)))
      const luz = fase(p, 0.86, 0.95)
      faro.emissiveIntensity = luz * 3
      haz.material.opacity = luz * 0.4
      aro.material.emissiveIntensity = 0.5 + luz * 1.6
      giratorio.rotation.y = mezclar(1.5, -0.42, fase(p, 0, 1, frena))
    },
  }
}
