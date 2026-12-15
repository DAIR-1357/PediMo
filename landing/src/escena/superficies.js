// Acabados de los materiales: relieve y manchas dibujados por código, que se repiten sin costura.
import { MeshPhysicalMaterial, MeshStandardMaterial, NoColorSpace } from 'three'
import { crearAzar, detalle, textura } from './comun.js'

const LADO = detalle(256)

/** Ruido suave que se repite. @param cu cuántas manchas a lo ancho. @param cv a lo alto @returns (u, v) => 0 a 1 */
function ruido(semilla, cu, cv = cu) {
  const azar = crearAzar(semilla)
  const puntos = Float32Array.from({ length: cu * cv }, azar)
  // Se llama cientos de miles de veces al pintar una textura: sin arreglos ni funciones por punto.
  return (u, v) => {
    const x = u * cu
    const y = v * cv
    const i = Math.floor(x)
    const j = Math.floor(y)
    let a = x - i
    let b = y - j
    a = a * a * (3 - 2 * a)
    b = b * b * (3 - 2 * b)
    const i0 = ((i % cu) + cu) % cu
    const i1 = (i0 + 1) % cu
    const j0 = (((j % cv) + cv) % cv) * cu
    const j1 = ((j0 / cu + 1) % cv) * cu
    return (puntos[j0 + i0] * (1 - a) + puntos[j0 + i1] * a) * (1 - b) + (puntos[j1 + i0] * (1 - a) + puntos[j1 + i1] * a) * b
  }
}
/** Varios ruidos encimados, cada uno más fino. */
export function capas(semilla, cu, cv = cu, veces = 4) {
  const r = Array.from({ length: veces }, (_, i) => ruido(semilla + i * 7, cu * 2 ** i, cv * 2 ** i))
  const total = 2 - 2 ** (1 - veces)
  return (u, v) => {
    let suma = 0
    let peso = 1
    for (const f of r) {
      suma += f(u, v) * peso
      peso /= 2
    }
    return suma / total
  }
}

/** Textura de grises. @param f (u, v) => 0 a 1 */
function grises(f, esColor = false) {
  const t = textura(LADO, LADO, (c) => {
    const datos = c.createImageData(LADO, LADO)
    for (let y = 0; y < LADO; y++) {
      for (let x = 0; x < LADO; x++) {
        const k = (y * LADO + x) * 4
        datos.data[k] = datos.data[k + 1] = datos.data[k + 2] = Math.max(0, Math.min(1, f(x / LADO, y / LADO))) * 255
        datos.data[k + 3] = 255
      }
    }
    c.putImageData(datos, 0, 0)
  }, [1, 1])
  if (!esColor) t.colorSpace = NoColorSpace
  return t
}

// relieve: alturas. manchas: multiplica al color. metros: cuánto mide la textura en las mallas que junta calle.js.
const RECETAS = {
  muro: () => {
    const [grueso, fino, sucio] = [capas(3, 5), capas(9, 26, 26, 3), capas(21, 2, 3)]
    return { relieve: (u, v) => grueso(u, v) * 0.6 + fino(u, v) * 0.4, manchas: (u, v) => 0.84 + sucio(u, v) * 0.2, fuerza: 2.2, metros: 1.7 }
  },
  barro: () => {
    const [grano, quemado] = [capas(5, 30, 30, 3), capas(14, 4)]
    return { relieve: grano, manchas: (u, v) => 0.62 + quemado(u, v) * 0.56, fuerza: 1.2, metros: 0.9 }
  },
  madera: () => {
    const [veta, tabla] = [capas(17, 34, 2, 3), capas(23, 5, 1)]
    return { relieve: veta, manchas: (u, v) => 0.6 + veta(u, v) * 0.35 + tabla(u, v) * 0.2, fuerza: 1.6, metros: 1.1 }
  },
  concreto: () => {
    const [grano, sucio] = [capas(31, 40, 40, 3), capas(37, 3)]
    return { relieve: grano, manchas: (u, v) => 0.78 + sucio(u, v) * 0.26, fuerza: 1, metros: 1.4 }
  },
  tela: () => {
    const [arruga, hilo] = [capas(41, 5, 5, 3), ruido(43, 128)]
    return { relieve: (u, v) => arruga(u, v) * 0.9 + hilo(u, v) * 0.1, manchas: (u, v) => 0.84 + arruga(u, v) * 0.2, fuerza: 2, metros: 0.8 }
  },
  cuero: () => {
    const poro = capas(47, 34, 34, 3)
    return { relieve: poro, manchas: (u, v) => 0.85 + poro(u, v) * 0.2, fuerza: 0.7, metros: 0.5 }
  },
  hoja: () => {
    const tono = capas(53, 8)
    return { relieve: tono, manchas: (u, v) => 0.6 + tono(u, v) * 0.6, fuerza: 0.6, metros: 1.2 }
  },
}
const hechas = new Map()

/** Material mate con su textura. @param nombre una de RECETAS */
export function acabado(nombre, color, extra = {}) {
  if (!hechas.has(nombre)) {
    const { relieve, manchas, fuerza, metros } = RECETAS[nombre]()
    hechas.set(nombre, { bumpMap: grises(relieve), map: grises(manchas, true), fuerza, metros })
  }
  const { bumpMap, map, fuerza, metros } = hechas.get(nombre)
  const m = new MeshStandardMaterial({ color, roughness: 0.92, bumpMap, bumpScale: fuerza, map, ...extra })
  m.userData.metros = metros
  return m
}

/** Pintura de vehículo: color debajo y barniz encima, que es lo que refleja el cielo. */
export const barniz = (color, extra = {}) => new MeshPhysicalMaterial({ color, roughness: 0.42, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.06, ...extra })
