// Lo que reflejan los materiales: un cielo de tarde con su sol, la calle tibia abajo y dos ventanales para los brillos.
import { BackSide, Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, SphereGeometry } from 'three'
import { textura } from './comun.js'

/** @param renderer el que va a dibujar la escena @returns textura para scene.environment */
export function crearAmbiente(renderer) {
  const escena = new Scene()
  const cielo = textura(8, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    for (const [p, color] of [[0, '#3f7fd6'], [0.3, '#8fc0f2'], [0.46, '#ffe3c2'], [0.5, '#ffd0a0'], [0.52, '#8d7f7c'], [0.7, '#5c5a68'], [1, '#3c3d4c']]) g.addColorStop(p, color)
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
  })
  escena.add(new Mesh(new SphereGeometry(20, 32, 24), new MeshBasicMaterial({ map: cielo, side: BackSide })))
  // Más brillantes que el blanco: así se ven como luces en la pintura y el metal.
  const luz = (geometria, [r, g, b], lugar) => {
    const m = new Mesh(geometria, new MeshBasicMaterial({ color: new Color(r, g, b), side: DoubleSide }))
    m.position.set(...lugar)
    m.lookAt(0, 0, 0)
    escena.add(m)
  }
  luz(new SphereGeometry(1.5, 16, 12), [34, 24, 15], [9, 7.5, 9.5])
  luz(new PlaneGeometry(13, 2.4), [4.2, 4.6, 5.2], [-1, 12, 6])
  luz(new PlaneGeometry(3, 9), [2.4, 3.2, 4.6], [-13, 4, 2])
  const pmrem = new PMREMGenerator(renderer)
  const { texture } = pmrem.fromScene(escena, 0.015)
  pmrem.dispose()
  return texture
}
