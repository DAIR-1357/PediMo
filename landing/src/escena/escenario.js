// Un solo renderer dibuja todas las escenas de abajo de la portada y copia cada cuadro al <canvas> de su sección.
// Cada archivo de escena exporta crear(), que devuelve { escena, camara, encuadre(w, h, p, giro, arriba), avanzar(p, t), ambiente }.
// arriba: qué parte del cuadro, desde arriba, tapa el texto de la sección (0 si va a un lado).
import { NeutralToneMapping, PCFShadowMap, WebGLRenderer } from 'three'
import { crearAmbiente } from './ambiente.js'
import { ceder } from './comun.js'
import { crearVigia } from './calidad.js'

const ESCENAS = {
  antojo: () => import('./antojo.js'),
  maqueta: () => import('./maqueta.js'),
  tienda: () => import('./tienda.js'),
  armado: () => import('./armado.js'),
  candado: () => import('./candado.js'),
  simbolo: () => import('./simbolo.js'),
}

/** Lanza si no hay WebGL. @returns {{ montar: Function, renderer: WebGLRenderer }} */
export function crearEscenario() {
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
  renderer.toneMapping = NeutralToneMapping // conserva los azules de la marca
  renderer.toneMappingExposure = 0.95
  renderer.shadowMap.enabled = !matchMedia('(max-width: 820px), (pointer: coarse)').matches
  renderer.shadowMap.type = PCFShadowMap
  renderer.setScissorTest(true)
  const ambiente = crearAmbiente(renderer)

  const fija = new URLSearchParams(location.search).has('fija')
  const puestos = []
  let densidad = Math.min(devicePixelRatio, 1.5)
  let lienzo = { w: 1, h: 1 }
  const giro = { x: 0, y: 0 }
  const cursor = { x: 0, y: 0 }
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return
    cursor.x = e.clientX / innerWidth - 0.5
    cursor.y = e.clientY / innerHeight - 0.5
  }, { passive: true })

  function medir(puesto) {
    puesto.w = Math.round(puesto.caja.clientWidth * densidad)
    puesto.h = Math.round(puesto.caja.clientHeight * densidad)
    if (!puesto.w || !puesto.h) return
    puesto.canvas.width = puesto.w
    puesto.canvas.height = puesto.h
    puesto.pendiente = true
    // En celular el texto de la sección va encima del dibujo: la escena se acomoda debajo de él.
    const texto = puesto.caja.closest('.viaje-fijo')?.querySelector('.viaje-texto')
    const [caja, letras] = [puesto.caja.getBoundingClientRect(), texto?.getBoundingClientRect()]
    puesto.arriba = letras && letras.width > caja.width * 0.6 ? Math.min(0.6, Math.max(0, (letras.bottom - caja.top) / caja.height)) : 0
    if (puesto.w > lienzo.w || puesto.h > lienzo.h) {
      lienzo = { w: Math.max(puesto.w, lienzo.w), h: Math.max(puesto.h, lienzo.h) }
      renderer.setSize(lienzo.w, lienzo.h, false)
    }
  }

  function dibujar(puesto, t) {
    const { w, h, vista, estado } = puesto
    if (!w || !h) return
    vista.avanzar(estado.p, t)
    vista.encuadre(w, h, estado.p, giro, puesto.arriba)
    renderer.setViewport(0, 0, w, h)
    renderer.setScissor(0, 0, w, h)
    renderer.render(vista.escena, vista.camara)
    puesto.pincel.clearRect(0, 0, w, h)
    // Sin nada que dibujar, el navegador conserva el cuadro de la escena anterior.
    if (renderer.info.render.calls) puesto.pincel.drawImage(renderer.domElement, 0, lienzo.h - h, w, h, 0, 0, w, h)
    puesto.ultimo = estado.p
    puesto.pendiente = false
  }

  const vigia = crearVigia(() => {
    if (densidad > 0.8) densidad = Math.max(0.8, densidad - 0.3)
    else if (renderer.shadowMap.enabled) {
      renderer.shadowMap.enabled = false
      for (const p of puestos) p.vista?.escena.traverse((m) => { if (m.material) m.material.needsUpdate = true })
    } else return
    lienzo = { w: 1, h: 1 }
    for (const p of puestos) if (p.vista) medir(p)
  })

  let anterior = null
  let t = 0
  function cuadro(ahora) {
    const ms = anterior === null ? 16 : ahora - anterior
    anterior = ahora
    t += Math.min(ms, 50) / 1000
    const k = Math.min(1, ms / 350)
    const [dx, dy] = [(cursor.x - giro.x) * k, (cursor.y - giro.y) * k]
    giro.x += dx
    giro.y += dy
    const movido = Math.abs(dx) + Math.abs(dy) > 0.0004
    let dibujadas = 0
    for (const p of puestos) {
      if (!p.visible || !p.vista) continue
      if (!p.pendiente && !p.vista.ambiente && !movido && Math.abs(p.estado.p - p.ultimo) < 0.0002) continue
      dibujar(p, t)
      dibujadas++
    }
    if (dibujadas) vigia(ms)
  }
  function decidir() {
    const andar = !document.hidden && puestos.some((p) => p.visible && p.vista)
    anterior = null
    renderer.setAnimationLoop(andar ? cuadro : null)
  }
  document.addEventListener('visibilitychange', decidir)

  async function preparar(puesto) {
    const { crear } = await ESCENAS[puesto.nombre]()
    await ceder()
    const vista = crear()
    vista.escena.environment = ambiente
    medir(puesto)
    vista.avanzar(0, 0)
    await ceder()
    await renderer.compileAsync(vista.escena, vista.camara)
    puesto.vista = vista
    dibujar(puesto, t)
    puesto.caja.append(puesto.canvas)
    setTimeout(() => puesto.caja.classList.add('dibujada'), 650) // cuando el dibujo terminó de aparecer, se quita la imagen fija
    new ResizeObserver(() => { medir(puesto); dibujar(puesto, t) }).observe(puesto.caja)
    decidir()
  }

  /**
   * @param caja elemento donde va el dibujo. @param estado objeto cuyo `p` (0 a 1) mueve el scroll.
   * @param alFallar se llama si la escena no se pudo crear
   */
  function montar(nombre, caja, estado, alFallar) {
    const canvas = document.createElement('canvas')
    const puesto = { nombre, caja, estado, canvas, pincel: canvas.getContext('2d'), visible: false, vista: null, ultimo: -1 }
    puestos.push(puesto)
    let pedida = false
    const pedir = () => {
      if (pedida) return
      pedida = true
      preparar(puesto).catch(alFallar)
    }
    new IntersectionObserver(([e]) => { if (e.isIntersecting) pedir() }, { rootMargin: '120% 0px' }).observe(caja)
    if (fija) return pedir()
    new IntersectionObserver(([e]) => { puesto.visible = e.isIntersecting; decidir() }).observe(caja)
  }

  // Para herramientas/capturar.mjs
  if (fija) window.pedimoEscenas = { puestos, dibujar, renderer }
  return { montar, renderer }
}
