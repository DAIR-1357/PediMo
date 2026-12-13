import { responderPagoSimulado } from '../../cliente/api.js'
import { leerPago } from '../../cliente/pago.js'
import Aviso from '../../componentes/Aviso.jsx'
import { reemplazarRuta } from '../../rutas.js'
import { useAccion } from '../useAccion.js'

/** Ocupa el lugar de la página de Mercado Pago con PEDIMO_PAGOS=simulado. En otros modos el servidor no la atiende. */
export default function PagoSimulado({ idPreferencia }) {
  const { ocupado, error, ejecutar } = useAccion()

  const responder = (aprobado) =>
    ejecutar(async () => {
      await responderPagoSimulado(idPreferencia, aprobado)
      if (idPreferencia.startsWith('sim-deuda-')) return reemplazarRuta('#/cierre') // ficha de un repartidor
      const pago = leerPago()
      reemplazarRuta(pago?.url.endsWith(idPreferencia) ? `#/c/pedido/${pago.pedidoId}` : '#/c/pedidos')
    })

  return (
    <section className="tarjeta" aria-label="Pago de prueba">
      <h2>Pago de prueba</h2>
      <Aviso>Solo para desarrollo: no se cobra nada.</Aviso>
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <button type="button" className="boton" disabled={ocupado} onClick={() => responder(true)}>Aprobar el pago</button>
      <button type="button" className="boton boton-peligro" disabled={ocupado} onClick={() => responder(false)}>Rechazar el pago</button>
    </section>
  )
}
