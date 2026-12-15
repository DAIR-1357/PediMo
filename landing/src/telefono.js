import { MUESTRAS, PANTALLAS, PASOS } from './pantallas.js'

const pantalla = (html) => `<div class="pantalla">${html}</div>`

/** Dibuja los teléfonos y cambia la pantalla del principal según el paso que se está leyendo. */
export function activarTelefonos({ sinMovimiento }) {
  for (const t of document.querySelectorAll('[data-pantalla]')) t.innerHTML = pantalla(PANTALLAS[t.dataset.pantalla])

  const telefono = document.getElementById('telefono-pasos')
  const pasos = [...document.querySelectorAll('#pasos li')]
  telefono.innerHTML = PASOS.map(pantalla).join('')

  function mostrar(n) {
    for (const [i, p] of [...telefono.children].entries()) p.classList.toggle('activa', i === n)
    for (const [i, p] of pasos.entries()) p.classList.toggle('leyendo', i === n)
    if (sinMovimiento) return
    telefono.style.setProperty('--giro-y', `${[16, -12, 10, -16][n]}deg`)
    telefono.style.setProperty('--giro-x', `${[4, 3, 6, 2][n]}deg`)
  }

  // El paso activo es el último que cruzó la línea de lectura, más abajo en teléfonos porque el dibujo va arriba.
  const angosto = matchMedia('(max-width: 820px)')
  let pendiente = false
  let actual = null
  function revisar() {
    pendiente = false
    const linea = innerHeight * (angosto.matches ? 0.9 : 0.8)
    const n = Math.max(0, pasos.findLastIndex((p) => p.firstElementChild.getBoundingClientRect().top < linea))
    if (n !== actual) mostrar((actual = n))
  }
  revisar()
  addEventListener('scroll', () => {
    if (pendiente) return
    pendiente = true
    requestAnimationFrame(revisar)
  }, { passive: true })
}

/** Teléfono de negocios y repartidores: al aparecer recorre sus pasos una sola vez; después cambia al tocar un paso. */
export function activarMuestra(raiz, { sinMovimiento }) {
  const telefono = raiz.querySelector('.telefono')
  const botones = [...raiz.querySelectorAll('button')]
  telefono.innerHTML = MUESTRAS[raiz.dataset.muestra].map(pantalla).join('')
  let reloj = null

  function mostrar(n) {
    for (const [i, b] of botones.entries()) {
      b.setAttribute('aria-pressed', i === n)
      telefono.children[i].classList.toggle('activa', i === n)
    }
  }
  mostrar(0)

  const observador = new IntersectionObserver((entradas) => {
    if (!entradas.some((e) => e.isIntersecting)) return
    observador.disconnect()
    let n = 0
    reloj = setInterval(() => {
      mostrar(++n)
      if (n === botones.length - 1) clearInterval(reloj)
    }, 2400)
  }, { threshold: 0.6 })
  if (!sinMovimiento) observador.observe(telefono)

  for (const [i, b] of botones.entries()) {
    b.addEventListener('click', () => {
      observador.disconnect()
      clearInterval(reloj)
      mostrar(i)
    })
  }
}
