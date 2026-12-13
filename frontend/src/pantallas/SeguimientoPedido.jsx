// Seguimiento de un pedido de la app con cuenta: etapa, pasos y, mientras va en camino, el repartidor en el mapa.
// La usa el detalle del pedido (cliente/PedidoDetalle.jsx). El enlace de WhatsApp no la usa: se puede
// reenviar y el mapa dejaría ver dónde vive el cliente.

import { useCallback, useEffect, useState } from 'react'
import MapaRepartidor from '../componentes/MapaRepartidor.jsx'
import PasosPedido from '../componentes/PasosPedido.jsx'
import { esRecoger, etapaCliente, PASOS_RECOGER, textoAntiguedad } from '../etapas.js'
import { EVENTO_UBICACION } from '../tiempoReal.js'

const REVISAR_MS = 20_000 // por si se pierde un aviso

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
          <MapaRepartidor negocio={pedido.negocio.ubicacion} destino={pedido.destino.ubicacion} repartidor={repartidor} />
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
