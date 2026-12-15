// Todo lo que se mueve al bajar. main.js lo carga con el primer gesto de la persona.
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'

gsap.registerPlugin(ScrollTrigger, SplitText)

/** Pausa entre pasos pesados para que el teléfono siga respondiendo al dedo. */
const ceder = () => new Promise((listo) => setTimeout(listo, 0))

// Cuándo empieza y termina cada tipo de escena.
const TRAMOS = {
  viaje: { start: 'top 35%', end: 'bottom 130%' }, // la sección se queda fija; el último tramo deja ver la escena terminada
  // En celular el texto va debajo del dibujo, así que cada paso se lee antes.
  pasos: matchMedia('(max-width: 820px)').matches ? { start: 'top bottom', end: 'bottom bottom' } : { start: 'top 75%', end: 'bottom 70%' },
  cuadro: { start: 'top 85%', end: 'center 45%' }, // avanza mientras cruza la pantalla
}

async function activarEscenas() {
  const { crearEscenario } = await import('./escena/escenario.js')
  await document.fonts?.load('800 40px "Outfit Variable"') // para los letreros
  await ceder()
  const escenario = crearEscenario()
  await ceder()
  for (const caja of document.querySelectorAll('[data-escena]')) {
    const estado = { p: 0 }
    const tipo = caja.dataset.tramo
    const trigger = tipo === 'pasos' ? document.getElementById('pasos') : tipo === 'viaje' ? caja.closest('.viaje') : caja
    gsap.to(estado, { p: 1, ease: 'none', scrollTrigger: { trigger, ...TRAMOS[tipo], scrub: 0.6 } })
    // Si una escena falla, esa sección vuelve a su imagen fija.
    escenario.montar(caja.dataset.escena, caja, estado, () => {
      caja.classList.add('sin-3d')
      ScrollTrigger.refresh()
    })
  }
}

const abajo = (e) => e.getBoundingClientRect().top > innerHeight
const ENTRAN = '.cabeza p, .mosaico li, .tarjetas li, .muestra, .requisitos li, .confianza dl > div, .preguntas details, .cierre p, .cierre .botones, .contacto .entrada, .canales, .lugar, .formulario'

/** Lo que todavía no se ve sube al aparecer, y las fotos se descubren. Lo que ya está a la vista no se toca. */
function activarEntradas() {
  const piezas = gsap.utils.toArray(ENTRAN).filter(abajo)
  const fotos = gsap.utils.toArray('.fotos li').filter(abajo)
  const entrar = (lista, desde, hasta) => {
    gsap.set(lista, desde)
    ScrollTrigger.batch(lista, {
      start: 'top 90%',
      once: true,
      onEnter: (grupo) => gsap.to(grupo, { ...hasta, ease: 'expo.out', stagger: { amount: Math.min(0.45, grupo.length * 0.08) }, clearProps: Object.keys(desde).join() }),
    })
  }
  entrar(piezas, { opacity: 0, y: 36 }, { opacity: 1, y: 0, duration: 0.9 })
  entrar(fotos, { clipPath: 'inset(100% 0% 0% 0% round 24px)' }, { clipPath: 'inset(0% 0% 0% 0% round 24px)', duration: 1.2 })
  // Quien salta con el teclado no debe caer en algo invisible.
  document.addEventListener('focusin', ({ target }) => {
    const p = [...piezas, ...fotos].find((e) => e.contains(target))
    if (p) gsap.set(p, { clearProps: 'opacity,transform,clipPath', overwrite: true })
  })
}

/** Cada renglón del título sube desde su propia línea. */
function activarTitulos() {
  for (const h2 of gsap.utils.toArray('.banda h2').filter(abajo)) {
    SplitText.create(h2, {
      type: 'lines',
      mask: 'lines',
      autoSplit: true,
      linesClass: 'linea',
      onSplit: ({ lines }) => gsap.from(lines, { yPercent: 115, duration: 1.1, ease: 'expo.out', stagger: 0.09, scrollTrigger: { trigger: h2, start: 'top 88%', once: true } }),
    })
  }
}

/** El fondo pasa de blanco a celeste, y de regreso, entre las secciones claras. */
function activarFondo() {
  document.documentElement.classList.add('fondo-vivo')
  for (const s of document.querySelectorAll('main > .banda:not(.panel)')) {
    const backgroundColor = s.classList.contains('celeste') ? '#e6f2ff' : '#ffffff'
    const pintar = () => gsap.to(document.body, { backgroundColor, duration: 0.7, ease: 'power1.out', overwrite: 'auto' })
    ScrollTrigger.create({ trigger: s, start: 'top 60%', end: 'bottom 60%', onEnter: pintar, onEnterBack: pintar })
  }
}

/** Los teléfonos del mosaico se inclinan hacia el cursor. */
function activarInclinacion() {
  if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return
  for (const li of document.querySelectorAll('.mosaico li')) {
    const inclinar = (x, y) => {
      li.style.setProperty('--inclina-y', `${x * 16}deg`)
      li.style.setProperty('--inclina-x', `${-y * 12}deg`)
    }
    li.addEventListener('pointermove', (e) => {
      const r = li.getBoundingClientRect()
      inclinar((e.clientX - r.left) / r.width - 0.5, (e.clientY - r.top) / r.height - 0.5)
    })
    li.addEventListener('pointerleave', () => inclinar(0, 0))
  }
}

export async function activarDesplazamiento({ con3d }) {
  activarFondo()
  activarTitulos()
  await ceder()
  activarEntradas()
  activarInclinacion()
  if (!con3d) return
  try {
    await activarEscenas()
  } catch {
    document.documentElement.classList.remove('con-3d')
  }
  ScrollTrigger.refresh()
}
