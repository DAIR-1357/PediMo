import { useCallback, useEffect, useRef, useState } from 'react'
import Icono from '../../componentes/Icono.jsx'
import { formatoHora } from '../../formato.js'
import { enlacePunto } from '../../repartidor/navegacion.js'
import { EVENTO_EMERGENCIA, EVENTO_PEDIDOS } from '../../tiempoReal.js'

/** Tres tonos. Algunos navegadores no suenan hasta que se toca la página: la franja siempre se ve. */
function sonar() {
  try {
    const audio = new AudioContext()
    for (const inicio of [0, 0.4, 0.8]) {
      const tono = audio.createOscillator()
      tono.frequency.value = 880
      tono.connect(audio.destination)
      tono.start(audio.currentTime + inicio)
      tono.stop(audio.currentTime + inicio + 0.25)
    }
    setTimeout(() => audio.close(), 2000)
  } catch {
    // Sin audio
  }
}

/** Franja con las emergencias abiertas, en todas las pantallas del panel. Solo avisa con el panel a la vista. */
export default function Emergencias({ obtener }) {
  const [abiertas, setAbiertas] = useState([])
  const conocidas = useRef(new Set())

  const consultar = useCallback(
    () =>
      obtener().then(
        (lista) => {
          if (lista.some((e) => !conocidas.current.has(e.id))) sonar()
          conocidas.current = new Set(lista.map((e) => e.id))
          setAbiertas(lista)
        },
        () => {}, // la pantalla de abajo ya muestra si no hay conexión
      ),
    [obtener],
  )

  useEffect(() => {
    consultar()
    const eventos = [EVENTO_EMERGENCIA, EVENTO_PEDIDOS] // "pedidos" también llega al reconectar
    eventos.forEach((e) => window.addEventListener(e, consultar))
    window.addEventListener('hashchange', consultar) // al volver de Soporte, ya resuelta
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, consultar))
      window.removeEventListener('hashchange', consultar)
    }
  }, [consultar])

  return abiertas.map((e) => (
    <section key={e.id} className="aviso aviso-error franja-emergencia" role="alert">
      <Icono nombre="error" />
      <span>
        <strong>Emergencia de {e.autor.nombre}</strong>, a las {formatoHora(e.creadoEn)}{e.pedidoId && `, con el pedido ${e.pedidoId}`}.{' '}
        {e.autor.telefono && <a href={`tel:${e.autor.telefono}`}>Llamar al {e.autor.telefono}</a>}{' '}
        {e.ubicacion ? <a href={enlacePunto(e.ubicacion)} target="_blank" rel="noreferrer">Ver dónde está</a> : 'No compartió su ubicación.'}{' '}
        <a href="#/admin/soporte">Responder en Soporte</a>
      </span>
    </section>
  ))
}
