// Seguimiento de un pedido de la app con cuenta: etapa, pasos y, mientras va en camino, el repartidor en el mapa.
// La usa el detalle del pedido (cliente/PedidoDetalle.jsx). El enlace de WhatsApp no la usa: se puede
// reenviar y el mapa dejaría ver dónde vive el cliente.

import { useCallback, useEffect, useRef, useState } from 'react'
import Aviso from '../componentes/Aviso.jsx'
import PasosPedido from '../componentes/PasosPedido.jsx'
import { esRecoger, etapaCliente, PASOS_RECOGER, textoAntiguedad } from '../etapas.js'
import { EVENTO_UBICACION } from '../tiempoReal.js'

const REVISAR_MS = 20_000 // por si se pierde un aviso

/** Mapa con negocio, entrega y repartidor. Se carga aparte, como pantallas/Mapa.jsx. */
function MapaEnCamino({ negocio, destino, repartidor }) {
  const contenedor = useRef(null)
  const mapa = useRef(null)
  const [listo, setListo] = useState(false)
  const [fallo, setFallo] = useState(false)

  useEffect(() => {
    let vigente = true
    import('../mapa.js').then(
      ({ crearMapaSeguimiento }) => {
        if (!vigente) return
        mapa.current = crearMapaSeguimiento(contenedor.current)
        setListo(true)
      },
      () => vigente && setFallo(true),
    )
    return () => {
      vigente = false
      mapa.current?.quitar()
      mapa.current = null
    }
  }, [])

  // Antes del encuadre: así entra el repartidor en cuanto aparece.
  useEffect(() => {
    if (listo) mapa.current.poner('repartidor', repartidor)
  }, [listo, repartidor])

  // Se encuadra al cargar y cuando aparece el repartidor; no en cada consulta, para no mover lo que el cliente acomodó.
  const hayRepartidor = repartidor !== null
  const fijos = JSON.stringify([negocio, destino])
  useEffect(() => {
    if (!listo) return
    const [n, d] = JSON.parse(fijos)
    mapa.current.poner('negocio', n)
    mapa.current.poner('destino', d)
    mapa.current.ajustar()
  }, [listo, fijos, hayRepartidor])

  if (fallo) return <Aviso>No se pudo cargar el mapa. Revisa tu señal.</Aviso>
  return <div ref={contenedor} className="mapa" role="group" aria-label="Mapa con el repartidor" />
}

/**
 * @param pedido de GET /api/cliente/cuenta/pedidos/:id
 * @param obtenerUbicacion () => Promise<ubicacion|null> de GET .../pedidos/:id/ubicacion. Estable.
 * Quien la muestre debe escuchar /api/cliente/cuenta/pedidos/:id/eventos con useTiempoReal.
 */
export default function SeguimientoPedido({ pedido, obtenerUbicacion }) {
  const enCamino = pedido.estado === 'RECOGIDO'
  const [ultimaUbicacion, setUbicacion] = useState(null)
  const ubicacion = enCamino ? ultimaUbicacion : null // fuera de camino no se muestra aunque quede la última
  const [ahora, setAhora] = useState(() => new Date())

  const leerUbicacion = useCallback(() => {
    obtenerUbicacion().then(
      (u) => {
        setUbicacion(u)
        setAhora(new Date())
      },
      () => setAhora(new Date()), // sin señal: se queda el último punto y su antigüedad lo dice
    )
  }, [obtenerUbicacion])

  useEffect(() => {
    if (!enCamino) return undefined
    leerUbicacion()
    const intervalo = setInterval(leerUbicacion, REVISAR_MS)
    window.addEventListener(EVENTO_UBICACION, leerUbicacion)
    return () => {
      clearInterval(intervalo)
      window.removeEventListener(EVENTO_UBICACION, leerUbicacion)
    }
  }, [enCamino, leerUbicacion])

  const etapa = etapaCliente({ ...pedido, porLlegar: ubicacion?.porLlegar ?? pedido.porLlegar }, ahora)
  const antiguedad = ubicacion && textoAntiguedad(ubicacion.actualizadaEn, ahora)
  const repartidor = ubicacion && { latitud: ubicacion.latitud, longitud: ubicacion.longitud }

  return (
    <section className="tarjeta" aria-label={`Pedido ${pedido.id}`}>
      <h2>Pedido {pedido.id} de {pedido.negocio.nombre}</h2>
      <p role="status"><strong>{etapa.texto}</strong></p>
      {etapa.detalle && <p>{etapa.detalle}</p>}
      <PasosPedido paso={etapa.paso} pasos={esRecoger(pedido) ? PASOS_RECOGER : undefined} />
      {pedido.repartidor && (
        <p>Repartidor: {pedido.repartidor.nombre}{pedido.repartidor.vehiculo ? ` · ${pedido.repartidor.vehiculo}` : ''}</p>
      )}
      {enCamino && (
        <>
          <MapaEnCamino negocio={pedido.negocio.ubicacion} destino={pedido.destino.ubicacion} repartidor={repartidor} />
          <p className="nota">
            {ubicacion === null
              ? 'Todavía no vemos la ubicación del repartidor. Tu pedido sigue en camino.'
              : antiguedad ?? (ubicacion.metros !== null ? `A unos ${ubicacion.metros} m de tu entrega` : 'Ubicación actual del repartidor')}
          </p>
        </>
      )}
    </section>
  )
}
