import { useEffect, useRef, useState } from 'react'

const ERRORES_GPS = {
  1: 'No diste permiso para usar tu ubicación. Toca el mapa para marcar el negocio.',
  2: 'No se pudo obtener tu ubicación. Toca el mapa para marcar el negocio.',
  3: 'Tu ubicación tardó demasiado. Intenta de nuevo o toca el mapa.',
}

/**
 * Mapa con la ubicación de un negocio.
 * @param inicial { latitud, longitud } o null; después el mapa lleva su propio marcador
 * @param alMarcar recibe la ubicación elegida. Sin él, es de solo lectura.
 */
export default function Mapa({ inicial = null, alMarcar }) {
  const contenedor = useRef(null)
  const mapa = useRef(null)
  const avisar = useRef(alMarcar)
  const [primera] = useState(inicial)
  const [marcada, setMarcada] = useState(inicial !== null)
  const [fallo, setFallo] = useState(false)
  const [gps, setGps] = useState({ buscando: false, mensaje: null })
  const editable = Boolean(alMarcar)

  useEffect(() => {
    avisar.current = alMarcar
  })

  useEffect(() => {
    let vigente = true
    import('../mapa.js').then(
      ({ crearMapa }) => {
        if (!vigente) return
        const recibir = (ubicacion) => {
          setMarcada(true)
          setGps({ buscando: false, mensaje: null })
          avisar.current(ubicacion)
        }
        mapa.current = crearMapa(contenedor.current, { ubicacion: primera, alMarcar: editable ? recibir : undefined })
      },
      () => vigente && setFallo(true),
    )
    return () => {
      vigente = false
      mapa.current?.quitar()
      mapa.current = null
    }
  }, [primera, editable])

  function usarGps() {
    if (!navigator.geolocation) {
      setGps({ buscando: false, mensaje: ERRORES_GPS[2] })
      return
    }
    setGps({ buscando: true, mensaje: null })
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (mapa.current === null) return // se cerró, o el mapa todavía no carga
        const ubicacion = { latitud: coords.latitude, longitud: coords.longitude }
        mapa.current.marcar(ubicacion)
        setMarcada(true)
        avisar.current(ubicacion)
        setGps({ buscando: false, mensaje: `Precisión aproximada: ${Math.round(coords.accuracy)} metros. Si el punto no está en tu negocio, muévelo.` })
      },
      (e) => setGps({ buscando: false, mensaje: ERRORES_GPS[e.code] ?? ERRORES_GPS[2] }),
      { enableHighAccuracy: true, timeout: 20_000 },
    )
  }

  if (fallo) {
    return (
      <div className="aviso aviso-alerta" role="alert">
        <p>No se pudo cargar el mapa. Revisa tu señal y recarga la página.</p>
        <button type="button" className="boton boton-secundario" onClick={() => window.location.reload()}>Recargar</button>
      </div>
    )
  }
  return (
    <div className="campo">
      {editable && (
        <button type="button" className="boton boton-secundario" disabled={gps.buscando} onClick={usarGps}>
          {gps.buscando ? 'Buscando…' : 'Estoy en el negocio: usar mi ubicación'}
        </button>
      )}
      <div ref={contenedor} className="mapa" role="group" aria-label="Mapa" />
      {editable && (
        <p className="nota" role="status">
          {gps.mensaje ?? (marcada ? 'Ubicación marcada. Puedes mover el punto.' : 'Toca el mapa justo donde está el negocio.')}
        </p>
      )}
    </div>
  )
}
