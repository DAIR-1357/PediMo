import { useCallback, useEffect } from 'react'
import MapaRepartidor from '../../componentes/MapaRepartidor.jsx'
import { textoAntiguedad } from '../../etapas.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { EVENTO_REPARTIDOR } from '../../tiempoReal.js'

const REVISAR_MS = 20_000 // por si se pierde un aviso

/** Quién viene por el pedido, el código para reconocerlo y por dónde va. Solo mientras no lo ha recogido. */
export default function RepartidorEnCamino({ pedidoId, repartidor, obtenerUbicacion }) {
  const { datos, recargar } = useConsulta(useCallback(() => obtenerUbicacion(pedidoId), [obtenerUbicacion, pedidoId]))

  useEffect(() => {
    const intervalo = setInterval(recargar, REVISAR_MS)
    window.addEventListener(EVENTO_REPARTIDOR, recargar)
    return () => {
      clearInterval(intervalo)
      window.removeEventListener(EVENTO_REPARTIDOR, recargar)
    }
  }, [recargar])

  const ubicacion = datos?.ubicacion ?? null
  return (
    <section className="tarjeta" aria-labelledby="titulo-repartidor">
      <h2 id="titulo-repartidor">{repartidor.nombre} viene por el pedido</h2>
      {repartidor.codigo && (
        <>
          <p className="clave">{repartidor.codigo}</p>
          <p className="nota">Pídele que te enseñe este código en su app antes de darle los productos.</p>
        </>
      )}
      {ubicacion && <MapaRepartidor negocio={datos.negocio} destino={null} repartidor={ubicacion} />}
      <p className="nota">
        {ubicacion === null
          ? 'Todavía no vemos dónde va: su ubicación llega solo con la app abierta.'
          : textoAntiguedad(ubicacion.actualizadaEn) ?? (ubicacion.metros === null ? 'Ubicación actual del repartidor' : `A unos ${ubicacion.metros} m de tu negocio, en línea recta`)}
      </p>
    </section>
  )
}
