// Moto de reparto con su repartidor. Avanza hacia +x; la cámara ve el lado +z. Medidas en metros aproximados.
import { CylinderGeometry, ExtrudeGeometry, Group, MeshBasicMaterial, PlaneGeometry, Shape, SphereGeometry, TorusGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { COLOR, dibujarSimbolo, material, pieza, textura, tramo } from './comun.js'

/** Perfil visto de lado, con grosor y orillas redondeadas. */
function perfil(dibujar, grosor, bisel = 0.05) {
  const forma = new Shape()
  dibujar(forma)
  const g = new ExtrudeGeometry(forma, { depth: grosor, bevelSize: bisel, bevelThickness: bisel, bevelSegments: 5, curveSegments: 20 })
  return g.translate(0, 0, -grosor / 2)
}

function crearRueda(x, mats) {
  const rueda = new Group()
  rueda.position.set(x, 0.36, 0)
  pieza(rueda, new TorusGeometry(0.28, 0.085, 16, 44), mats.goma)
  pieza(rueda, new TorusGeometry(0.2, 0.022, 10, 36), mats.metal)
  pieza(rueda, new CylinderGeometry(0.06, 0.06, 0.16, 18), mats.metal, [0, 0, 0], [Math.PI / 2, 0, 0])
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    tramo(rueda, [Math.cos(a) * 0.05, Math.sin(a) * 0.05, 0], [Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0], 0.016, mats.metal)
  }
  return rueda
}

function crearRepartidor(mats) {
  const r = new Group()
  const { chamarra, pantalon, piel, casco, vidrio, zapato, franja } = mats
  tramo(r, [-0.3, 0.98, 0], [-0.17, 1.38, 0], 0.185, chamarra)
  pieza(r, new SphereGeometry(0.2, 24, 18), pantalon, [-0.32, 0.93, 0])
  tramo(r, [-0.15, 1.52, 0], [-0.12, 1.62, 0], 0.07, piel)
  pieza(r, new SphereGeometry(0.165, 28, 22), piel, [-0.07, 1.74, 0])
  pieza(r, new SphereGeometry(0.215, 36, 28, 0, Math.PI * 2, 0, Math.PI * 0.62), casco, [-0.09, 1.77, 0], [0, 0, 0.16])
  pieza(r, new SphereGeometry(0.22, 28, 14, Math.PI * 0.62, Math.PI * 0.76, Math.PI * 0.34, Math.PI * 0.24), vidrio, [-0.085, 1.77, 0])
  pieza(r, new TorusGeometry(0.212, 0.016, 8, 40, Math.PI), franja, [-0.09, 1.775, 0], [0, 0, 0.16])
  for (const z of [1, -1]) {
    tramo(r, [-0.15, 1.42, z * 0.2], [0.06, 1.16, z * 0.29], 0.066, chamarra)
    tramo(r, [0.06, 1.16, z * 0.29], [0.36, 1.2, z * 0.27], 0.056, chamarra)
    pieza(r, new SphereGeometry(0.062, 16, 12), mats.guante, [0.42, 1.2, z * 0.265])
    tramo(r, [-0.28, 0.92, z * 0.11], [0.14, 0.9, z * 0.16], 0.09, pantalon)
    tramo(r, [0.14, 0.9, z * 0.16], [0.17, 0.52, z * 0.15], 0.07, pantalon)
    tramo(r, [0.15, 0.43, z * 0.15], [0.3, 0.42, z * 0.15], 0.056, zapato)
  }
  return r
}

function crearCaja(mats) {
  const caja = new Group()
  pieza(caja, new RoundedBoxGeometry(0.66, 0.6, 0.62, 5, 0.055), mats.caja)
  pieza(caja, new RoundedBoxGeometry(0.69, 0.13, 0.65, 4, 0.05), mats.tapa, [0, 0.29, 0])
  const logo = textura(512, 512, (c) => {
    c.scale(5.12, 5.12)
    dibujarSimbolo(c, '#071f50', '#0785f9')
  })
  const calca = new MeshBasicMaterial({ map: logo, transparent: true, toneMapped: false, color: '#e9f0fb' })
  for (const z of [1, -1]) pieza(caja, new PlaneGeometry(0.44, 0.44), calca, [0.01, -0.04, z * 0.3135], [0, z > 0 ? 0 : Math.PI, 0]).castShadow = false
  return caja
}

export function crearMoto() {
  const moto = new Group()
  const pintura = { roughness: 0.24, metalness: 0.12 }
  const mats = {
    goma: material(COLOR.goma, { roughness: 0.9 }), metal: material(COLOR.metal, { metalness: 0.9, roughness: 0.25 }),
    azul: material(COLOR.electrico, pintura), blanco: material('#f4f8ff', pintura), marino: material(COLOR.marino, pintura),
    asiento: material('#171c2a', { roughness: 0.6 }), caja: material('#f7faff', { roughness: 0.5 }), tapa: material(COLOR.electrico, { roughness: 0.4 }),
    chamarra: material('#0b57c4', { roughness: 0.85 }), pantalon: material('#27324d', { roughness: 0.95 }), piel: material('#b97a56', { roughness: 0.7 }),
    casco: material('#ffffff', { roughness: 0.16 }), vidrio: material('#0a1226', { roughness: 0.08, metalness: 0.6 }), franja: material(COLOR.electrico, pintura),
    zapato: material('#f0f4fb'), guante: material('#141a2a'), faro: material('#ffffff', { emissive: '#fff1cf', emissiveIntensity: 2.4 }),
    calavera: material('#ff3b30', { emissive: '#ff2a1f', emissiveIntensity: 1.6 }),
  }

  const cuerpo = new Group()
  const ruedas = [crearRueda(-0.72, mats), crearRueda(0.8, mats)]
  moto.add(cuerpo, ...ruedas)

  // Carenado trasero
  pieza(cuerpo, perfil((f) => {
    f.moveTo(-1.02, 0.78)
    f.quadraticCurveTo(-0.98, 0.9, -0.75, 0.86)
    f.lineTo(-0.1, 0.8)
    f.quadraticCurveTo(0.0, 0.62, 0.02, 0.44)
    f.lineTo(-0.3, 0.42)
    f.quadraticCurveTo(-0.42, 0.68, -0.72, 0.7)
    f.quadraticCurveTo(-0.92, 0.7, -1.02, 0.78)
  }, 0.3, 0.06), mats.azul)
  // Motor, piso y escudo delantero
  pieza(cuerpo, new RoundedBoxGeometry(0.5, 0.2, 0.24, 4, 0.07), mats.goma, [-0.5, 0.42, 0])
  pieza(cuerpo, new RoundedBoxGeometry(0.62, 0.09, 0.4, 4, 0.04), mats.marino, [0.17, 0.36, 0])
  pieza(cuerpo, perfil((f) => {
    f.moveTo(0.36, 0.34)
    f.quadraticCurveTo(0.5, 0.42, 0.5, 0.62)
    f.lineTo(0.4, 1.02)
    f.quadraticCurveTo(0.44, 1.12, 0.54, 1.08)
    f.quadraticCurveTo(0.7, 0.86, 0.68, 0.66)
    f.quadraticCurveTo(0.62, 0.42, 0.44, 0.32)
  }, 0.3, 0.06), mats.azul)
  pieza(cuerpo, perfil((f) => {
    f.moveTo(0.58, 0.62)
    f.lineTo(0.55, 0.92)
    f.lineTo(0.62, 0.84)
    f.quadraticCurveTo(0.68, 0.72, 0.64, 0.6)
  }, 0.37, 0.02), mats.blanco)
  // Asiento
  pieza(cuerpo, perfil((f) => {
    f.moveTo(-0.92, 0.95)
    f.quadraticCurveTo(-0.6, 0.98, -0.36, 0.9)
    f.quadraticCurveTo(-0.14, 0.88, -0.06, 0.9)
    f.lineTo(-0.08, 0.84)
    f.lineTo(-0.9, 0.9)
  }, 0.22, 0.05), mats.asiento)
  // Horquilla, salpicaderas y escape
  for (const z of [0.1, -0.1]) tramo(cuerpo, [0.6, 0.78, z], [0.8, 0.36, z], 0.03, mats.metal)
  pieza(cuerpo, new TorusGeometry(0.38, 0.05, 10, 30, 1.9), mats.azul, [0.8, 0.36, 0], [0, 0, 0.75]).scale.z = 2
  pieza(cuerpo, new TorusGeometry(0.38, 0.045, 10, 30, 1.2), mats.marino, [-0.72, 0.36, 0], [0, 0, 1.9]).scale.z = 2
  tramo(cuerpo, [-0.92, 0.42, 0.19], [-0.5, 0.35, 0.19], 0.055, mats.metal)
  // Manubrio, espejos y luces
  tramo(cuerpo, [0.46, 1.02, 0], [0.42, 1.17, 0], 0.05, mats.marino)
  tramo(cuerpo, [0.42, 1.19, -0.33], [0.42, 1.19, 0.33], 0.024, mats.asiento)
  for (const z of [1, -1]) {
    tramo(cuerpo, [0.43, 1.2, z * 0.21], [0.44, 1.41, z * 0.3], 0.011, mats.metal)
    pieza(cuerpo, new SphereGeometry(0.075, 18, 12), mats.asiento, [0.44, 1.45, z * 0.31]).scale.set(0.35, 0.8, 1)
  }
  pieza(cuerpo, new SphereGeometry(0.115, 24, 18), mats.faro, [0.62, 1.02, 0]).scale.set(0.7, 0.85, 1.15)
  pieza(cuerpo, new SphereGeometry(0.07, 18, 12), mats.calavera, [-1.07, 0.78, 0]).scale.set(0.6, 0.6, 1.8)

  const caja = crearCaja(mats)
  caja.position.set(-0.86, 1.37, 0)
  pieza(cuerpo, new RoundedBoxGeometry(0.5, 0.05, 0.34, 3, 0.02), mats.metal, [-0.86, 1.03, 0])
  const repartidor = crearRepartidor(mats)
  cuerpo.add(caja, repartidor)

  return {
    grupo: moto,
    /** @param t segundos. @param distancia metros recorridos */
    mover(t, distancia) {
      for (const r of ruedas) r.rotation.z = -distancia / 0.365
      cuerpo.position.y = Math.sin(t * 9) * 0.008 + Math.sin(t * 5.3) * 0.008
      cuerpo.rotation.z = Math.sin(t * 3.1) * 0.008
      caja.position.y = 1.37 + Math.sin(t * 9 - 0.8) * 0.006
      repartidor.rotation.z = Math.sin(t * 2.2) * 0.012
    },
  }
}
