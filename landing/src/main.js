import { activarCarrusel } from './carrusel.js'
import { CONFIG } from './config.js'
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
$('contacto').hidden = !$('contacto').querySelector('a:not([hidden])')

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

for (const c of todos('[data-carrusel]')) activarCarrusel(c, { sinMovimiento })
activarTelefonos({ sinMovimiento })
for (const m of todos('[data-muestra]')) activarMuestra(m, { sinMovimiento })

// --- Escena 3D: después de que la página ya se lee. Si algo falla, queda la imagen fija. ---

if (!sinMovimiento && !navigator.connection?.saveData) {
  const iniciar = () => import('./escena/index.js').then((m) => m.iniciarEscena($('escena'))).catch(() => {})
  const cuandoPueda = () => (window.requestIdleCallback ? requestIdleCallback(iniciar, { timeout: 2500 }) : setTimeout(iniciar, 600))
  if (document.readyState === 'complete') cuandoPueda()
  else addEventListener('load', cuandoPueda, { once: true })
}
