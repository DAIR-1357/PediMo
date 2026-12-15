import { useCallback } from 'react'
import { irAPagar } from '../../cliente/pago.js'
import Aviso from '../../componentes/Aviso.jsx'
import TeEsperan from '../../componentes/TeEsperan.jsx'
import CargosApp from '../../componentes/CargosApp.jsx'
import Icono from '../../componentes/Icono.jsx'
import MontoProductos from '../../componentes/MontoProductos.jsx'
import Opciones from '../../componentes/Opciones.jsx'
import Precio from '../../componentes/Precio.jsx'
import PuntoMapa from '../../componentes/PuntoMapa.jsx'
import Renglones from '../../componentes/Renglones.jsx'
import TotalConSaldo from '../../componentes/TotalConSaldo.jsx'
import { esRecoger } from '../../etapas.js'
import { formatoFechaHora, formatoHora, formatoPesos } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { useTiempoReal } from '../../tiempoReal.js'
import { useAvisos } from '../../useAvisos.js'
import Confirmacion from '../admin/Confirmacion.jsx'
import EstadoConsulta from '../restaurante/EstadoConsulta.jsx'
import Chat from '../Chat.jsx'
import SeguimientoPedido from '../SeguimientoPedido.jsx'
import { useAccion } from '../useAccion.js'
import Calificar from './Calificar.jsx'
import VolverAPedir from './VolverAPedir.jsx'

const SIN_ENTREGAR = ['CANCELADO', 'RECHAZADO', 'DEVUELTO']
const CON_CHAT = ['ASIGNADO', 'RECOGIDO']
const SIN_ACEPTAR = ['PAGO_PENDIENTE', 'POR_CONFIRMAR']

/** Los plazos los vuelve a revisar el servidor. */
const puedeCalificar = ({ calificarHasta }) => calificarHasta !== null && Date.now() <= Date.parse(calificarHasta)

const ESPERA_DEVOLUCION = ['EN_REVISION', 'EN_PROCESO', 'PARTE_EN_PROCESO']

const NO_RECOGIDO = 'Tu pedido estuvo listo y nadie pasó por él, así que tu pago no se devuelve. Si no estás de acuerdo, escríbenos a soporte.'

/** Lo que decide el servidor sobre un pago con tarjeta de un pedido que no se entregó. */
const DEVOLUCION = {
  EN_REVISION: 'Estamos revisando por qué no se entregó. Aquí verás si se devuelve tu pago.',
  EN_PROCESO: 'Estamos devolviendo tu pago a la tarjeta.',
  DEVUELTA: 'Devolvimos tu pago. Puede tardar unos días en verse en tu tarjeta, según tu banco.',
  PARTE_EN_PROCESO: 'Estamos devolviendo esa parte a tu tarjeta.',
  PARTE_DEVUELTA: 'Devolvimos esa parte. Puede tardar unos días en verse en tu tarjeta, según tu banco.',
  NO_APLICA: 'El repartidor fue a entregarlo y nadie lo recibió, así que tu pago no se devuelve. Si no estás de acuerdo, escríbenos a soporte.',
}

/** Cancelado o rechazado sin cargo: el saldo que usó vuelve a su cuenta. Si el pago no se devuelve, el saldo tampoco. */
const regresoSuSaldo = (p) =>
  p.saldoUsadoCentavos > 0 && SIN_ENTREGAR.includes(p.estado) && p.cargo === null && !['EN_REVISION', 'NO_APLICA'].includes(p.devolucion)

/** Lo que el negocio quitó al aceptar. Los montos del resumen ya son sin eso. */
function Agotado({ quitados: q }) {
  const partes = [[q.aTarjetaCentavos, 'a tu tarjeta'], [q.aSaldoCentavos, 'a tu saldo']].filter(([centavos]) => centavos > 0).map(([centavos, destino]) => `${formatoPesos(centavos)} ${destino}`)
  return (
    <Aviso role="status">
      Se agotó: {q.productos.map((p) => `${p.cantidad} × ${p.nombre}`).join(', ')}. El negocio te manda lo demás y tu pedido cuesta {formatoPesos(q.diferenciaCentavos)} menos.
      {partes.length > 0 && ` ${q.devuelto ? 'Te devolvimos' : 'Te estamos devolviendo'} ${partes.join(' y ')}.`}
    </Aviso>
  )
}

/** Por qué cuesta cancelar. Solo si el negocio ya lo aceptó y se pagó con tarjeta. */
const textoCargo = ({ estado, cancelacionConCargo, sinConfirmar }) =>
  `El negocio ya aceptó tu pedido. Cancelarlo cuesta ${formatoPesos(cancelacionConCargo.cargoCentavos)}: una parte de los productos${estado === 'ASIGNADO' && !sinConfirmar ? ', el envío, porque el repartidor ya va en camino,' : ''} y la cuota de servicio.`

/** A dónde vuelve su dinero al cancelar. */
const destinoDevolucion = ({ saldoUsadoCentavos = 0 }) => (saldoUsadoCentavos > 0 ? 'a tu tarjeta y, lo que pagaste con saldo, a tu saldo' : 'a tu tarjeta')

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

function Clave({ pedido }) {
  const { claveEntrega, receptor } = pedido
  return (
    <section className="tarjeta" aria-label="Tu clave de entrega">
      <h2>Tu clave de entrega</h2>
      <p className="clave">{claveEntrega}</p>
      {pedido.requiereEdad && <p><strong>Lleva alcohol: quien lo reciba debe mostrar una identificación.</strong></p>}
      {receptor
        ? <p><strong>Compártesela a {receptor.nombre}.</strong> Se la da al repartidor solo cuando tenga el pedido en las manos. No la compartas con nadie más.</p>
        : <p>Dásela {esRecoger(pedido) ? 'al negocio' : 'al repartidor'} solo cuando tengas tu pedido en las manos. No la compartas con nadie más.</p>}
    </section>
  )
}

function ChatRepartidor({ api, pedidoId }) {
  return (
    <Chat
      yo="CLIENTE"
      otro="tu repartidor"
      abrir="Escribir a tu repartidor"
      nota="No escribas aquí tu clave de entrega. Dásela cuando tengas tu pedido en las manos."
      obtener={useCallback(() => api.obtenerChat(pedidoId), [api, pedidoId])}
      enviar={(mensaje) => api.enviarMensaje(pedidoId, mensaje)}
      marcarLeido={useCallback((hasta) => api.marcarLeido(pedidoId, hasta), [api, pedidoId])}
    />
  )
}

function Resumen({ pedido: p }) {
  const conTarjeta = p.metodoPago === 'TARJETA'
  const recoge = esRecoger(p)
  const terminado = p.estado === 'ENTREGADO' || SIN_ENTREGAR.includes(p.estado)
  return (
    <section className="tarjeta" aria-label="Resumen">
      <h2>Resumen</h2>
      <p className="nota">{formatoFechaHora(p.creadoEn)}</p>
      <ul className="lista">
        {p.productos.map((x, i) => (
          <li key={i} className="fila">
            <span>
              {x.cantidad} × {x.nombre} <Opciones opciones={x.opciones} />
              {x.notas && <span className="nota nota-producto">{x.notas}</span>}
            </span>
            <span><Precio precioCentavos={x.precioUnitarioCentavos} precioListaCentavos={x.precioListaCentavos} /> c/u</span>
          </li>
        ))}
      </ul>
      {p.notas && <p className="texto-libre"><strong>Notas:</strong> {p.notas}</p>}
      {recoge
        ? <p><strong>Recoger en:</strong> {p.negocio.nombre}, {p.negocio.direccion}</p>
        : <p><strong>Entregar en:</strong> {p.destino.direccion}</p>}
      {recoge && !terminado && p.negocio.ubicacion && <PuntoMapa de="negocio" ubicacion={p.negocio.ubicacion} />}
      {p.receptor && <p><strong>Lo recibe:</strong> {p.receptor.nombre}, {p.receptor.telefono}</p>}
      {p.programadoPara && <p><strong>Programado para:</strong> {formatoHora(p.programadoPara)}</p>}
      <dl className="montos">
        <MontoProductos {...p} />
        {!recoge && (
          <>
            <dt>Envío</dt>
            <dd>{formatoPesos(p.tarifaClienteCentavos)}</dd>
          </>
        )}
        <CargosApp {...p} />
        <TotalConSaldo
          totalCentavos={p.totalCentavos}
          saldoUsadoCentavos={p.saldoUsadoCentavos}
          etiqueta={conTarjeta || terminado ? 'Total' : 'Pagas al recibir'}
          porPagar={conTarjeta ? 'Con tarjeta' : terminado ? 'En efectivo' : 'Pagas al recibir'}
        />
      </dl>
      {conTarjeta && !terminado && p.estado !== 'PAGO_PENDIENTE' && <p className="nota">Pagado con tarjeta: no pagues nada al recibir.</p>}
      {p.cargo && (
        <dl className="montos">
          <dt>Pagaste por cancelarlo</dt>
          <dd>{formatoPesos(p.cargo.cargoCentavos)}</dd>
          <dt>Se te devuelve</dt>
          <dd>{formatoPesos(p.cargo.devolucionCentavos)}</dd>
          <Renglones filas={[['De eso, regresó a tu saldo', p.cargo.aSaldoCentavos]]} />
        </dl>
      )}
      {regresoSuSaldo(p) && <p>Los {formatoPesos(p.saldoUsadoCentavos)} que usaste de tu saldo regresaron a tu cuenta.</p>}
      {DEVOLUCION[p.devolucion] && <p>{recoge && p.devolucion === 'NO_APLICA' ? NO_RECOGIDO : DEVOLUCION[p.devolucion]}</p>}
    </section>
  )
}

/** Seguimiento en vivo de un pedido propio. @param token de la sesión, para escuchar los cambios */
export default function PedidoDetalle({ api, pedidoId, token, carrito, alRearmar }) {
  const consulta = useConsulta(useCallback(() => api.obtenerPedido(pedidoId), [api, pedidoId]), { enVivo: true })
  const obtenerUbicacion = useCallback(() => api.obtenerUbicacion(pedidoId), [api, pedidoId])
  const p = consulta.datos
  const enCurso = p !== undefined && p.estado !== 'ENTREGADO' && !SIN_ENTREGAR.includes(p.estado)
  const esperaPago = ESPERA_DEVOLUCION.includes(p?.devolucion)
  useTiempoReal((enCurso || esperaPago) && token !== null ? `/api/cliente/cuenta/pedidos/${pedidoId}/eventos` : null, token)
  const avisosBloqueados = useAvisos(enCurso, token, api.guardarTokenPush)

  async function cancelar(cargoCentavos) {
    try {
      await api.cancelarPedido(pedidoId, cargoCentavos)
    } finally {
      consulta.recargar() // si falló porque el pedido avanzó, se ve su estado o el cargo nuevo
    }
  }

  async function calificar(calificacion) {
    try {
      await api.calificarPedido(pedidoId, calificacion)
    } finally {
      consulta.recargar() // si se perdió la respuesta, se ve que ya quedó
    }
  }

  return (
    <>
      <a className="volver" href="#/c/pedidos"><Icono nombre="volver" />Ver mis pedidos</a>
      <EstadoConsulta consulta={consulta} />
      {p && (
        <>
          {p.esperaHasta && <TeEsperan hasta={p.esperaHasta} />}
          <SeguimientoPedido pedido={p} obtenerUbicacion={obtenerUbicacion} />
          {p.estado === 'PAGO_PENDIENTE' && <Pago api={api} pedidoId={p.id} recargar={consulta.recargar} />}
          {p.estado === 'POR_CONFIRMAR' && (
            <Aviso>
              {p.programadoPara ? 'Si el negocio está cerrado, responderá cuando abra.' : ''} Si no responde pronto, el pedido se rechaza solo.
            </Aviso>
          )}
          {p.quitados && <Agotado quitados={p.quitados} />}
          {p.sinRepartidor && (
            <Aviso role="status">
              Todavía no hay repartidor para tu pedido. Seguimos buscando: si nadie lo toma pronto, se cancela solo
              y {p.metodoPago === 'TARJETA' ? 'te devolvemos tu pago' : 'no pagas nada'}.
            </Aviso>
          )}
          {avisosBloqueados && enCurso && <p className="nota">No te avisaremos cómo va tu pedido: permite las notificaciones de Pedimo en los ajustes del teléfono.</p>}
          {CON_CHAT.includes(p.estado) && <ChatRepartidor api={api} pedidoId={p.id} />}
          {p.claveEntrega && <Clave pedido={p} />}
          {puedeCalificar(p) && <Calificar pedido={p} enviar={calificar} />}
          {p.calificacion && <p role="status">Gracias por calificar este pedido.</p>}
          <Resumen pedido={p} />
          <VolverAPedir pedido={p} carrito={carrito} alRearmar={alRearmar} />
          {!SIN_ACEPTAR.includes(p.estado) && <a className="boton boton-secundario" href={`#/c/soporte/${p.id}`}>Reportar un problema</a>}
          {p.cancelable && (
            <Confirmacion
              textoAbrir="Cancelar pedido"
              pregunta={p.metodoPago === 'TARJETA' && p.estado !== 'PAGO_PENDIENTE' ? `Se devolverá el pago ${destinoDevolucion(p)}.` : 'El negocio ya no lo preparará.'}
              textoConfirmar="Confirmar cancelación"
              alConfirmar={() => cancelar()}
            />
          )}
          {/* Si cambia el cargo mientras lo lee, se vuelve a preguntar. */}
          {p.cancelacionConCargo && (
            <Confirmacion
              key={p.cancelacionConCargo.cargoCentavos}
              textoAbrir="Cancelar con cargo"
              pregunta={`${textoCargo(p)} Se te devuelven ${formatoPesos(p.cancelacionConCargo.devolucionCentavos)}${p.saldoUsadoCentavos > 0 ? ': primero a tu tarjeta y lo demás a tu saldo' : ' a tu tarjeta'}.`}
              textoConfirmar={`Cancelar y pagar ${formatoPesos(p.cancelacionConCargo.cargoCentavos)}`}
              alConfirmar={() => cancelar(p.cancelacionConCargo.cargoCentavos)}
            />
          )}
        </>
      )}
    </>
  )
}
