// Mapa de OpenStreetMap. Se carga aparte, solo cuando una pantalla lo muestra (pantallas/Mapa.jsx).

import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const ATLIACA = [17.6529, -99.3731]
const ACERCAMIENTO = 17

/**
 * @param lugar texto del marcador para lectores de pantalla
 * @param alMarcar recibe { latitud, longitud } al tocar el mapa o arrastrar el marcador. Sin él, el mapa es de solo lectura.
 * @returns { marcar(ubicacion), quitar() }
 */
export function crearMapa(elemento, { ubicacion, lugar, alMarcar }) {
  // Sin animación: Leaflet falla si el mapa se cierra a media animación.
  const mapa = L.map(elemento, { zoomAnimation: false }).setView(ATLIACA, 15)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
  }).addTo(mapa)

  let marcador = null
  const avisar = ({ lat, lng }) => alMarcar({ latitud: Number(lat.toFixed(6)), longitud: Number(lng.toFixed(6)) })

  function poner(punto) {
    if (marcador) {
      marcador.setLatLng(punto)
      return
    }
    const icon = L.divIcon({ className: 'marcador', iconSize: [28, 28] })
    marcador = L.marker(punto, { icon, draggable: Boolean(alMarcar), alt: lugar }).addTo(mapa)
    if (alMarcar) marcador.on('dragend', () => avisar(marcador.getLatLng()))
  }

  function marcar({ latitud, longitud }) {
    poner([latitud, longitud])
    mapa.setView([latitud, longitud], Math.max(mapa.getZoom(), ACERCAMIENTO), { animate: false })
  }

  if (ubicacion) marcar(ubicacion)
  if (alMarcar) {
    mapa.on('click', ({ latlng }) => {
      poner(latlng)
      avisar(latlng)
    })
  }
  return { marcar, quitar: () => mapa.remove() }
}

/**
 * Mapa de solo lectura con varios negocios. Toca uno para ver su nombre.
 * @param negocios [{ nombre, nivel: 'ALTA'|'NORMAL', ubicacion }] al menos uno
 * @returns { quitar() }
 */
export function crearMapaNegocios(elemento, negocios) {
  const mapa = L.map(elemento, { zoomAnimation: false }).setView(ATLIACA, 15)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
  }).addTo(mapa)
  const puntos = negocios.map(({ nombre, nivel, ubicacion }) => {
    const punto = [ubicacion.latitud, ubicacion.longitud]
    const lado = nivel === 'ALTA' ? 34 : 20
    const texto = document.createElement('span') // como texto y no como HTML: el nombre lo escribe el negocio
    texto.textContent = nombre
    L.marker(punto, { icon: L.divIcon({ className: 'marcador', iconSize: [lado, lado] }), alt: nombre, title: nombre }).bindPopup(texto).addTo(mapa)
    return punto
  })
  mapa.fitBounds(L.latLngBounds(puntos), { padding: [32, 32], maxZoom: 16, animate: false })
  return { quitar: () => mapa.remove() }
}

const NOMBRES_SEGUIMIENTO = { negocio: 'Negocio', destino: 'Tu entrega', repartidor: 'Repartidor' }

/**
 * Mapa de solo lectura para seguir un pedido: negocio, punto de entrega y repartidor.
 * @returns { poner(nombre, ubicacion|null), ajustar(), quitar() }
 */
export function crearMapaSeguimiento(elemento) {
  const mapa = L.map(elemento, { zoomAnimation: false }).setView(ATLIACA, 15)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
  }).addTo(mapa)
  const marcadores = {}

  /** Pone, mueve o quita (con null) el marcador de ese nombre. */
  function poner(nombre, ubicacion) {
    const actual = marcadores[nombre]
    if (ubicacion === null) {
      actual?.remove()
      delete marcadores[nombre]
      return
    }
    const punto = [ubicacion.latitud, ubicacion.longitud]
    if (actual) {
      actual.setLatLng(punto)
      return
    }
    const icon = L.divIcon({ className: `marcador marcador-${nombre}`, iconSize: [24, 24] })
    marcadores[nombre] = L.marker(punto, { icon, alt: NOMBRES_SEGUIMIENTO[nombre], title: NOMBRES_SEGUIMIENTO[nombre], keyboard: false }).addTo(mapa)
  }

  /** Encuadra todos los marcadores. */
  function ajustar() {
    const puntos = Object.values(marcadores).map((m) => m.getLatLng())
    if (puntos.length === 1) mapa.setView(puntos[0], ACERCAMIENTO, { animate: false })
    else if (puntos.length > 1) mapa.fitBounds(L.latLngBounds(puntos), { padding: [32, 32], maxZoom: ACERCAMIENTO, animate: false })
  }

  return { poner, ajustar, quitar: () => mapa.remove() }
}
