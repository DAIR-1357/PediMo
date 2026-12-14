// El carrusel es una lista que se desliza con CSS. Aquí solo se agregan flechas, avance y movimiento automático.

const ICONOS = { atras: 'M15 5l-7 7 7 7', siguiente: 'M9 5l7 7-7 7', pausa: 'M9 5v14M15 5v14', seguir: 'M8 5l11 7-11 7z' }
const icono = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONOS[n]}"/></svg>`

function crearBoton(nombre, etiqueta, alPulsar) {
  const b = document.createElement('button')
  b.type = 'button'
  b.innerHTML = icono(nombre)
  b.setAttribute('aria-label', etiqueta)
  b.addEventListener('click', alPulsar)
  return b
}

export function activarCarrusel(raiz, { sinMovimiento }) {
  const pista = raiz.querySelector('.pista')
  const behavior = sinMovimiento ? 'auto' : 'smooth'
  const recorrido = () => pista.scrollWidth - pista.clientWidth
  const paso = () => pista.children[1].offsetLeft - pista.children[0].offsetLeft
  const mover = (n) => pista.scrollBy({ left: n * paso(), behavior })

  const cada = Number(raiz.dataset.auto ?? 0)
  let andando = cada > 0 && !sinMovimiento
  let pausa = null
  function cambiar(valor) {
    andando = valor
    if (!pausa) return
    pausa.innerHTML = icono(andando ? 'pausa' : 'seguir')
    pausa.setAttribute('aria-label', andando ? 'Pausar' : 'Reproducir')
  }
  const detener = () => cambiar(false)

  const atras = crearBoton('atras', 'Anterior', () => { detener(); mover(-1) })
  const siguiente = crearBoton('siguiente', 'Siguiente', () => { detener(); mover(1) })
  const avance = document.createElement('div')
  avance.className = 'avance'
  avance.innerHTML = '<i></i>'
  const controles = document.createElement('div')
  controles.className = 'controles ancho'
  controles.append(atras, siguiente, avance)
  raiz.append(controles)

  function pintar() {
    const maximo = recorrido()
    const p = maximo > 0 ? pista.scrollLeft / maximo : 1
    const visible = pista.clientWidth / pista.scrollWidth
    avance.firstChild.style.transform = `scaleX(${Math.min(1, visible + p * (1 - visible))})`
    atras.disabled = pista.scrollLeft < 4
    siguiente.disabled = pista.scrollLeft > maximo - 4
  }
  pista.addEventListener('scroll', pintar, { passive: true })
  new ResizeObserver(pintar).observe(pista)

  pista.addEventListener('keydown', (e) => {
    const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (!n) return
    e.preventDefault()
    detener()
    mover(n)
  })

  // Automático: se detiene al tocarlo, y espera si está fuera de pantalla o con el cursor encima.
  if (!andando) return
  let visible = false
  let encima = false
  pausa = crearBoton('pausa', 'Pausar', () => cambiar(!andando))
  siguiente.after(pausa)
  pista.addEventListener('pointerdown', detener)
  pista.addEventListener('wheel', (e) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) detener() }, { passive: true })
  pista.addEventListener('pointerenter', () => { encima = true })
  pista.addEventListener('pointerleave', () => { encima = false })
  new IntersectionObserver(([e]) => { visible = e.isIntersecting }, { threshold: 0.4 }).observe(raiz)
  setInterval(() => {
    if (!andando || !visible || encima || document.hidden || pista.contains(document.activeElement)) return
    if (siguiente.disabled) pista.scrollTo({ left: 0, behavior })
    else mover(1)
  }, cada)
}
