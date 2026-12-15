import { activarCarrusel } from './carrusel.js'
import { CONFIG } from './config.js'
import { activarFormulario } from './contacto.js'
import { activarMuestra, activarTelefonos } from './telefono.js'

const $ = (id) => document.getElementById(id)
const todos = (selector) => document.querySelectorAll(selector)
const sinMovimiento = matchMedia('(prefers-reduced-motion: reduce)').matches

// --- Enlaces que dependen de config.js. Sin dato, los de unirse llevan a los requisitos y los demás no se ven. ---

const https = (url) => (/^https:\/\//.test(url) ? url.replace(/\/+$/, '') : null)
const app = https(CONFIG.urlApp)
const telefono = /^\d{10}$/.test(CONFIG.telefono) ? CONFIG.telefono : null
const whatsapp = (texto) => `https://wa.me/52${telefono}?text=${encodeURIComponent(texto)}`
const MENSAJES = { negocio: 'Hola, quiero registrar mi negocio en Pedimo.', repartidor: 'Hola, quiero ser repartidor de Pedimo.' }
const conRegistro = app !== null && CONFIG.registroAbierto

for (const a of todos('[data-unirse]')) {
  if (conRegistro) a.href = `${app}/#/registro`
  else if (telefono) a.href = whatsapp(MENSAJES[a.dataset.unirse])
}
for (const p of todos('[data-sin-registro]')) {
  if (conRegistro) p.hidden = true
  else if (telefono) p.textContent = 'El registro en línea abre pronto. Mientras, escríbenos por WhatsApp.'
}
if (CONFIG.estado === 'abierto') {
  for (const e of todos('[data-proximamente]')) e.hidden = true
  for (const a of todos('[data-pedir]')) {
    if (app) Object.assign(a, { href: `${app}/#/c/inicio`, hidden: false })
  }
}
const ENLACES = {
  privacidad: app && `${app}/#/privacidad`,
  whatsapp: telefono && whatsapp('Hola, tengo una pregunta sobre Pedimo.'),
  correo: CONFIG.correo && `mailto:${CONFIG.correo}`,
  facebook: https(CONFIG.facebook),
  instagram: https(CONFIG.instagram),
}
for (const a of todos('[data-enlace]')) {
  const href = ENLACES[a.dataset.enlace]
  if (href) Object.assign(a, { href, hidden: false })
}
$('redes').hidden = !$('redes').querySelector('a:not([hidden])')

// --- Contacto: cada canal aparece al llenarlo en config.js, y el formulario, con la dirección del servidor. ---

const api = https(CONFIG.urlApi) ?? (import.meta.env.DEV ? 'http://localhost:3000' : null)
const canales = $('canales')
for (const li of canales.children) li.hidden = li.firstElementChild.hidden
canales.hidden = !canales.querySelector('li:not([hidden])')
if (telefono) canales.querySelector('[data-dato=telefono]').textContent = telefono.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3')
canales.querySelector('[data-dato=correo]').textContent = CONFIG.correo
$('contacto-pronto').hidden = api !== null || !canales.hidden
$('contacto-texto').hidden = !$('contacto-pronto').hidden
if (api) activarFormulario(api)

// --- Barra y menú ---

const barra = $('barra')
const menu = $('menu')
const abrir = $('abrir-menu')
const fijar = () => barra.classList.toggle('fija', scrollY > 30)
addEventListener('scroll', fijar, { passive: true })
fijar()
function alternarMenu(abierto) {
  menu.classList.toggle('abierto', abierto)
  barra.classList.toggle('con-menu', abierto)
  abrir.setAttribute('aria-expanded', abierto)
}
const menuAbierto = () => abrir.getAttribute('aria-expanded') === 'true'
abrir.addEventListener('click', () => alternarMenu(!menuAbierto()))
menu.addEventListener('click', (e) => { if (e.target.closest('a')) alternarMenu(false) })
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || !menuAbierto()) return
  alternarMenu(false)
  abrir.focus()
})

// La sección que se está leyendo
const alMedio = new IntersectionObserver((entradas) => {
  for (const { target, isIntersecting } of entradas) {
    const enlace = menu.querySelector(`[href="#${target.id}"]`)
    if (isIntersecting) enlace?.setAttribute('aria-current', 'true')
    else enlace?.removeAttribute('aria-current')
  }
}, { rootMargin: '-45% 0px -54%' })
for (const s of todos('main > section[id]')) alMedio.observe(s)

for (const c of todos('[data-carrusel]')) activarCarrusel(c, { sinMovimiento })
activarTelefonos({ sinMovimiento })
for (const m of todos('[data-muestra]')) activarMuestra(m, { sinMovimiento })

// --- Movimiento y 3D: después de que la página ya se lee. Si algo falla, quedan las imágenes fijas. ---

/** Lo que está debajo de la portada no gasta nada hasta que la persona hace algo. */
function primerGesto() {
  if (scrollY > 0 || new URLSearchParams(location.search).has('fija')) return Promise.resolve()
  return new Promise((listo) => {
    const gestos = ['scroll', 'pointermove', 'pointerdown', 'touchstart', 'keydown']
    const seguir = () => {
      for (const g of gestos) removeEventListener(g, seguir)
      listo()
    }
    for (const g of gestos) addEventListener(g, seguir, { passive: true })
  })
}

if (!sinMovimiento && !navigator.connection?.saveData) {
  const raiz = document.documentElement
  raiz.classList.toggle('con-3d', 'WebGL2RenderingContext' in window)
  const sin3d = () => raiz.classList.remove('con-3d')
  // Se descarga desde ya, junto con la página (en datos móviles es lo que más tarda); se ejecuta hasta que la página está lista.
  const portada = raiz.classList.contains('con-3d') ? import('./escena/index.js').catch(() => null) : Promise.resolve(null)
  const iniciar = async () => {
    // La portada es la primera en usar WebGL: si no puede, las demás escenas se quedan con su imagen fija.
    const modulo = await portada
    if (modulo) await modulo.iniciarEscena($('escena')).catch(sin3d)
    else sin3d()
    await primerGesto()
    import('./desplazamiento.js').then((m) => m.activarDesplazamiento({ con3d: raiz.classList.contains('con-3d') })).catch(sin3d)
  }
  const cuandoPueda = () => (window.requestIdleCallback ? requestIdleCallback(iniciar, { timeout: 2500 }) : setTimeout(iniciar, 600))
  if (document.readyState === 'complete') cuandoPueda()
  else addEventListener('load', cuandoPueda, { once: true })
}
