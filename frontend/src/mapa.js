// Mapa de OpenStreetMap. Se carga aparte, solo cuando una pantalla lo muestra (pantallas/Mapa.jsx).

import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

const ATLIACA = [17.6529, -99.3731]
const ACERCAMIENTO = 17

/**
 * @param alMarcar recibe { latitud, longitud } al tocar el mapa o arrastrar el marcador. Sin él, el mapa es de solo lectura.
 * @returns { marcar(ubicacion), quitar() }
 */
export function crearMapa(elemento, { ubicacion, alMarcar }) {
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
    marcador = L.marker(punto, { icon, draggable: Boolean(alMarcar), alt: 'Ubicación del negocio' }).addTo(mapa)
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
