import { useCallback } from 'react'
import Aviso from '../../componentes/Aviso.jsx'
import CargosApp from '../../componentes/CargosApp.jsx'
import MontoProductos from '../../componentes/MontoProductos.jsx'
import Opciones from '../../componentes/Opciones.jsx'
import Precio from '../../componentes/Precio.jsx'
import Estado from '../../componentes/Estado.jsx'
import Icono from '../../componentes/Icono.jsx'
import { esRecoger } from '../../etapas.js'
import { formatoHora, formatoPesos } from '../../formato.js'
import { formatoDia, textoEstadoDe, textoMetodoPago } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import FormularioMotivo from '../FormularioMotivo.jsx'
import EntregarEnLocal from './EntregarEnLocal.jsx'
import EstadoConsulta from './EstadoConsulta.jsx'
import ImprimirTicket from './ImprimirTicket.jsx'
import Boton from '../admin/Boton.jsx'
import { useAccion } from '../useAccion.js'
import MensajeCliente from './MensajeCliente.jsx'
import RepartidorEnCamino from './RepartidorEnCamino.jsx'
import ResponderPedido from './ResponderPedido.jsx'

const EN_CURSO = ['PENDIENTE', 'ASIGNADO', 'RECOGIDO']
const CANCELABLES = ['PENDIENTE', 'ASIGNADO'] // el servidor lo vuelve a validar

/** En los envíos, avisarle al repartidor es opcional: si el negocio no lo toca, todo sigue igual. */
function ListoParaRepartidor({ listoEn, avisarListo }) {
  const { ocupado, error, ejecutar } = useAccion()
  if (listoEn) return <p className="nota">Avisaste a las {formatoHora(listoEn)} que ya está listo.</p>
  return (
    <>
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <Boton clase="boton-secundario" disabled={ocupado} onClick={() => ejecutar(avisarListo)}>{ocupado ? 'Avisando…' : 'Avisar al repartidor que está listo'}</Boton>
    </>
  )
}

function Pedido({ pedido, alCancelar, mensaje, responder, enLocal, obtenerUbicacion, imprimir, esEmpleado }) {
  const recoge = esRecoger(pedido)
  const enCurso = EN_CURSO.includes(pedido.estado)
  const entregado = pedido.estado === 'ENTREGADO'
  const cancelable = CANCELABLES.includes(pedido.estado)
  const deApp = pedido.origen === 'APP'
  const conTarjeta = pedido.metodoPago === 'TARJETA'
  return (
    <>
      {enCurso && pedido.mensaje && <MensajeCliente estado={pedido.mensaje} telefono={pedido.clienteTelefono} {...mensaje} />}
      {/* Solo llega en pedidos sin mensaje. */}
      {enCurso && pedido.claveEntrega && (
        <section className="tarjeta" aria-label="Clave de entrega">
          <h2>Clave de entrega</h2>
          <p className="clave">{pedido.claveEntrega}</p>
          <p className="nota">Díctasela solo al cliente. El repartidor se la pide al entregar.</p>
        </section>
      )}
      {recoge && pedido.estado === 'PENDIENTE' && <EntregarEnLocal pedido={pedido} {...enLocal} esEmpleado={esEmpleado} />}
      {pedido.repartidor && <RepartidorEnCamino pedidoId={pedido.id} repartidor={pedido.repartidor} obtenerUbicacion={obtenerUbicacion} />}
      <article className="tarjeta">
        <div className="fila">
          <h2>Pedido {pedido.id}</h2>
          <Estado valor={pedido.estado}>{textoEstadoDe(pedido)}</Estado>
        </div>
        {(pedido.motivoRechazo ?? pedido.motivoCancelacion) && <p>Motivo: {pedido.motivoRechazo ?? pedido.motivoCancelacion}</p>}
        <p>{formatoDia(pedido.dia)}</p>
        {deApp && <p>Pedido desde la app. Pago: {textoMetodoPago(pedido.metodoPago)}</p>}
        {pedido.programadoPara && <p><strong>Programado para entregarse a las {formatoHora(pedido.programadoPara)}</strong></p>}
        {enCurso && pedido.listoEstimado && (
          <p>{pedido.programadoPara ? 'Tenlo listo a las' : 'Dijiste que estaría listo a las'} {formatoHora(pedido.listoEstimado)}</p>
        )}
        {pedido.apartado && <p className="nota">Buscaremos repartidor 45 minutos antes de la entrega. Hasta entonces el cliente puede cancelarlo: no lo prepares todavía.</p>}
        <ul className="lista">
          {pedido.productos.map((p, i) => (
            <li key={i} className="fila">
              <span>
                {p.cantidad} × {p.nombre} <Opciones opciones={p.opciones} />
                {p.notas && <span className="nota nota-producto">{p.notas}</span>}
              </span>
              <span><Precio precioCentavos={p.precioUnitarioCentavos} precioListaCentavos={p.precioListaCentavos} /> c/u</span>
            </li>
          ))}
        </ul>
        {pedido.quitados.length > 0 && <p className="nota">Quitaste por agotado: {pedido.quitados.map((q) => `${q.cantidad} × ${q.nombre}`).join(', ')}</p>}
        {pedido.notas && <p className="texto-libre"><strong>Notas:</strong> {pedido.notas}</p>}
        <div>
          <h3>Cliente</h3>
          <p>{pedido.clienteNombre}</p>
          <p>{pedido.clienteDireccion}{!recoge && ` (${pedido.distanciaKm} km)`}</p>
          <p><a href={`tel:${pedido.clienteTelefono}`}>{pedido.clienteTelefono}</a></p>
        </div>
        <dl className="montos">
          <MontoProductos {...pedido} />
          {!recoge && (
            <>
              <dt>Envío</dt>
              <dd>{formatoPesos(pedido.tarifaClienteCentavos)}</dd>
            </>
          )}
          <CargosApp {...pedido} />
          <dt className="monto-principal">Total del cliente</dt>
          <dd className="monto-principal">{formatoPesos(pedido.totalClienteCentavos)}</dd>
          {/* Un pedido cancelado no genera comisión, salvo que Pedimo lo pague igual. */}
          {pedido.comisionRestauranteCentavos !== null && (enCurso || entregado || pedido.canceladoCobrado) && (
            <>
              <dt>{entregado || pedido.canceladoCobrado ? 'Tu comisión a Pedimo' : 'Tu comisión al entregarse'}</dt>
              <dd>{formatoPesos(pedido.comisionRestauranteCentavos)}</dd>
            </>
          )}
        </dl>
      </article>
      {enCurso && <ImprimirTicket pedir={(ancho) => imprimir(pedido.id, ancho)} />}
      {!recoge && cancelable && !pedido.apartado && <ListoParaRepartidor listoEn={pedido.listoEn} avisarListo={enLocal.avisarListo} />}
      {pedido.pagadoAnticipado && (cancelable || pedido.estado === 'CANCELADO') && (
        <Aviso role="status">
          {cancelable ? 'Si cancelas, la' : 'La'} transferencia debe devolverse fuera del sistema.
        </Aviso>
      )}
      {pedido.cargoProductosCentavos !== null && (
        <Aviso tipo="exito" role="status">
          El cliente lo canceló después de que lo aceptaste. Ya no lo prepares: pagó {formatoPesos(pedido.cargoProductosCentavos)} de los productos, y Pedimo te los paga en tu corte, menos tu comisión.
        </Aviso>
      )}
      {pedido.canceladoCobrado && pedido.cargoProductosCentavos === null && <Aviso tipo="exito" role="status">{recoge ? 'Nadie pasó por él' : 'El repartidor ya lo había recogido'}: Pedimo te lo paga en tu corte, menos tu comisión.</Aviso>}
      {pedido.revision === 'EN_REVISION' && <Aviso role="status">Nadie pasó por él. Pedimo está revisando qué pasó: te lo paga en tu corte, salvo que haya sido falla del negocio.</Aviso>}
      {pedido.revision === 'FALLA_NEGOCIO' && (
        <Aviso role="status">Pedimo revisó el pedido: no se pudo recoger por una falla del negocio. Se le devolvió el pago al cliente; no lo cobras ni pagas comisión.{!esEmpleado && ' Si no estás de acuerdo, repórtalo aquí abajo.'}</Aviso>
      )}
      {pedido.compensacionCentavos > 0 && (
        <Aviso tipo="exito" role="status">Ningún repartidor lo tomó. Pedimo te abona {formatoPesos(pedido.compensacionCentavos)} en tu corte.</Aviso>
      )}
      {pedido.sinRepartidor && (
        <Aviso role="status">
          Ningún repartidor lo ha tomado. Seguimos buscando: si puedes, espera para prepararlo.
          {deApp ? ' Si nadie lo toma, se cancela solo.' : ' Si ya no quieres esperar, cancélalo y avísale a tu cliente.'}
        </Aviso>
      )}
      {pedido.estado === 'POR_CONFIRMAR' && <ResponderPedido {...responder} pedido={pedido} />}
      {conTarjeta && cancelable && <Aviso role="status">Si cancelas, se devuelve el pago al cliente.</Aviso>}
      {!esEmpleado && <a className="volver" href={`#/restaurante/soporte/${pedido.id}`}><Icono nombre="soporte" />Reportar un problema</a>}
      {cancelable && (
        <FormularioMotivo
          textoAbrir="Cancelar pedido"
          pregunta="¿Por qué se cancela el pedido?"
          textoConfirmar="Confirmar cancelación"
          alConfirmar={alCancelar}
        />
      )}
    </>
  )
}

export default function DetallePedido({ api, pedidoId, esEmpleado }) {
  const consulta = useConsulta(useCallback(() => api.obtenerPedido(pedidoId), [api, pedidoId]), { enVivo: true })

  async function cancelar(motivo) {
    if (motivo.trim() === '') throw new Error('Escribe el motivo')
    await api.cancelarPedido(pedidoId, motivo)
    consulta.recargar()
  }

  const responder = {
    aceptar: async (minutos, quitar) => {
      await api.aceptarPedido(pedidoId, minutos, quitar)
      consulta.recargar()
    },
    rechazar: async (motivo) => {
      if (motivo.trim() === '') throw new Error('Escribe el motivo')
      await api.rechazarPedido(pedidoId, motivo)
      consulta.recargar()
    },
  }

  const enLocal = {
    avisarListo: async () => {
      await api.avisarListo(pedidoId)
      consulta.recargar()
    },
    entregar: async (clave, edadConfirmada) => {
      try {
        await api.entregarPedido(pedidoId, clave, edadConfirmada)
      } finally {
        consulta.recargar() // con 3 intentos fallidos se ve que quedó bloqueada
      }
    },
    noRecogido: async (menor) => {
      await api.reportarNoRecogido(pedidoId, menor)
      consulta.recargar()
    },
  }

  const mensaje = {
    recargar: consulta.recargar,
    reenviar: async () => {
      await api.reenviarMensaje(pedidoId)
      consulta.recargar()
    },
    corregir: async (telefono) => {
      await api.corregirTelefono(pedidoId, telefono)
      consulta.recargar()
    },
  }

  return (
    <>
      <a className="volver" href="#/restaurante/pedidos"><Icono nombre="volver" />Volver a los pedidos</a>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos && <Pedido pedido={consulta.datos} alCancelar={cancelar} mensaje={mensaje} responder={responder} enLocal={enLocal} obtenerUbicacion={api.obtenerUbicacion} imprimir={api.imprimirPedido} esEmpleado={esEmpleado} />}
    </>
  )
}
