import { useCallback } from 'react'
import { irAPagar } from '../../cliente/pago.js'
import Aviso from '../../componentes/Aviso.jsx'
import CargosApp from '../../componentes/CargosApp.jsx'
import Icono from '../../componentes/Icono.jsx'
import MontoProductos from '../../componentes/MontoProductos.jsx'
import Precio from '../../componentes/Precio.jsx'
import { formatoFechaHora, formatoPesos } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { useTiempoReal } from '../../tiempoReal.js'
import Confirmacion from '../admin/Confirmacion.jsx'
import EstadoConsulta from '../restaurante/EstadoConsulta.jsx'
import SeguimientoPedido from '../SeguimientoPedido.jsx'
import { useAccion } from '../useAccion.js'

const SIN_ENTREGAR = ['CANCELADO', 'RECHAZADO', 'DEVUELTO']
const CANCELABLES = ['PAGO_PENDIENTE', 'POR_CONFIRMAR'] // el servidor lo vuelve a validar

/** Lo que decide el servidor sobre un pago con tarjeta de un pedido que no se entregó. */
const DEVOLUCION = {
  EN_REVISION: 'Estamos revisando por qué no se entregó. Aquí verás si se devuelve tu pago.',
  EN_PROCESO: 'Estamos devolviendo tu pago a la tarjeta.',
  DEVUELTA: 'Devolvimos tu pago. Puede tardar unos días en verse en tu tarjeta, según tu banco.',
  NO_APLICA: 'El repartidor fue a entregarlo y nadie lo recibió, así que tu pago no se devuelve. Si no estás de acuerdo, escríbenos a soporte.',
}

function Pago({ api, pedidoId, recargar }) {
  const { ocupado, error, ejecutar } = useAccion()

  const pagar = () =>
    ejecutar(async () => {
      try {
        irAPagar(pedidoId, await api.abrirPago(pedidoId))
      } catch (e) {
        recargar() // quizá ya se pagó o se canceló
        throw e
      }
    })

  return (
    <section className="tarjeta" aria-label="Pago pendiente">
      <p>El negocio recibirá tu pedido cuando se apruebe el pago.</p>
      <p className="nota">Si tu tarjeta no pasó, puedes intentar con otra.</p>
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <button type="button" className="boton" disabled={ocupado} onClick={pagar}>Continuar al pago</button>
    </section>
  )
}

function Clave({ clave }) {
  return (
    <section className="tarjeta" aria-label="Tu clave de entrega">
      <h2>Tu clave de entrega</h2>
      <p className="clave">{clave}</p>
      <p>Dásela al repartidor solo cuando tengas tu pedido en las manos. No la compartas con nadie más.</p>
    </section>
  )
}

function Resumen({ pedido: p }) {
  const conTarjeta = p.metodoPago === 'TARJETA'
  const terminado = p.estado === 'ENTREGADO' || SIN_ENTREGAR.includes(p.estado)
  return (
    <section className="tarjeta" aria-label="Resumen">
      <h2>Resumen</h2>
      <p className="nota">{formatoFechaHora(p.creadoEn)}</p>
      <ul className="lista">
        {p.productos.map((x) => (
          <li key={x.productoId} className="fila">
            <span>
              {x.cantidad} × {x.nombre}
              {x.notas && <span className="nota nota-producto">{x.notas}</span>}
            </span>
            <span><Precio precioCentavos={x.precioUnitarioCentavos} precioListaCentavos={x.precioListaCentavos} /> c/u</span>
          </li>
        ))}
      </ul>
      {p.notas && <p className="texto-libre"><strong>Notas:</strong> {p.notas}</p>}
      <p><strong>Entregar en:</strong> {p.destino.direccion}</p>
      <dl className="montos">
        <MontoProductos {...p} />
        <dt>Envío</dt>
        <dd>{formatoPesos(p.tarifaClienteCentavos)}</dd>
        <CargosApp {...p} />
        <dt className="monto-principal">{conTarjeta || terminado ? 'Total' : 'Pagas al recibir'}</dt>
        <dd className="monto-principal">{formatoPesos(p.totalCentavos)}</dd>
      </dl>
      {conTarjeta && !terminado && p.estado !== 'PAGO_PENDIENTE' && <p className="nota">Pagado con tarjeta: no pagues nada al recibir.</p>}
      {DEVOLUCION[p.devolucion] && <p>{DEVOLUCION[p.devolucion]}</p>}
    </section>
  )
}

/** Seguimiento en vivo de un pedido propio. @param token de la sesión, para escuchar los cambios */
export default function PedidoDetalle({ api, pedidoId, token }) {
  const consulta = useConsulta(useCallback(() => api.obtenerPedido(pedidoId), [api, pedidoId]), { enVivo: true })
  const obtenerUbicacion = useCallback(() => api.obtenerUbicacion(pedidoId), [api, pedidoId])
  const p = consulta.datos
  const enCurso = p !== undefined && p.estado !== 'ENTREGADO' && !SIN_ENTREGAR.includes(p.estado)
  const esperaPago = p?.devolucion === 'EN_REVISION' || p?.devolucion === 'EN_PROCESO'
  useTiempoReal((enCurso || esperaPago) && token !== null ? `/api/cliente/cuenta/pedidos/${pedidoId}/eventos` : null, token)

  async function cancelar() {
    try {
      await api.cancelarPedido(pedidoId)
    } finally {
      consulta.recargar() // si falló porque el negocio ya lo aceptó, se ve su estado
    }
  }

  return (
    <>
      <a className="volver" href="#/c/pedidos"><Icono nombre="volver" />Ver mis pedidos</a>
      <EstadoConsulta consulta={consulta} />
      {p && (
        <>
          <SeguimientoPedido pedido={p} obtenerUbicacion={obtenerUbicacion} />
          {p.estado === 'PAGO_PENDIENTE' && <Pago api={api} pedidoId={p.id} recargar={consulta.recargar} />}
          {p.estado === 'POR_CONFIRMAR' && <Aviso>Si el negocio no responde pronto, el pedido se rechaza solo.</Aviso>}
          {p.sinRepartidor && (
            <Aviso role="status">
              Todavía no hay repartidor para tu pedido. Seguimos buscando: si nadie lo toma pronto, se cancela solo
              y {p.metodoPago === 'TARJETA' ? 'te devolvemos tu pago' : 'no pagas nada'}.
            </Aviso>
          )}
          {p.claveEntrega && <Clave clave={p.claveEntrega} />}
          <Resumen pedido={p} />
          {CANCELABLES.includes(p.estado) && (
            <Confirmacion
              textoAbrir="Cancelar pedido"
              pregunta={p.metodoPago === 'TARJETA' && p.estado === 'POR_CONFIRMAR' ? 'Se devolverá el pago a tu tarjeta.' : 'El negocio ya no lo preparará.'}
              textoConfirmar="Confirmar cancelación"
              alConfirmar={cancelar}
            />
          )}
        </>
      )}
    </>
  )
}
