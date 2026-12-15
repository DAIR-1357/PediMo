import { useCallback, useState } from 'react'
import { textoCausa } from '../../admin/cancelaciones.js'
import { diaLocal } from '../../cierre.js'
import Aviso from '../../componentes/Aviso.jsx'
import CargosApp from '../../componentes/CargosApp.jsx'
import Estado from '../../componentes/Estado.jsx'
import Renglones from '../../componentes/Renglones.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { esRecoger } from '../../etapas.js'
import { formatoHora, formatoPesos } from '../../formato.js'
import { contarPedidos, textoEstadoDe, textoEstadoPago, textoEstadoPedido, textoMensaje } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import ConConsulta from './ConConsulta.jsx'
import Confirmacion from './Confirmacion.jsx'
import Destrabar from './Destrabar.jsx'
import NuevoReclamo from './NuevoReclamo.jsx'
import ResolverCancelacion from './ResolverCancelacion.jsx'
import VerClave from './VerClave.jsx'

const EN_CURSO = ['PENDIENTE', 'ASIGNADO', 'RECOGIDO']
const ESTADOS_RECLAMABLES = ['ENTREGADO', 'CANCELADO', 'DEVUELTO']

/** Quién lo lleva, o por qué nadie. */
function textoReparto(p) {
  if (esRecoger(p)) return 'El cliente pasa por él al negocio'
  if (p.repartidor) return `Repartidor: ${p.repartidor.nombre}`
  return p.apartado ? 'Se ofrece a los repartidores 45 minutos antes' : 'Sin repartidor'
}

function Pedido({ api, pedido: p, desbloquear, resolver, destrabar }) {
  return (
    <li className="tarjeta">
      <div className="fila">
        <h2>Pedido {p.id}</h2>
        <Estado valor={p.estado}>{textoEstadoDe(p)}</Estado>
      </div>
      <div>
        <p><strong>{p.restaurante.nombre}</strong></p>
        {p.programadoPara && <p>Programado para las {formatoHora(p.programadoPara)}</p>}
        <p>{textoReparto(p)}</p>
        <p>{p.clienteNombre}, {p.clienteTelefono}</p>
        {p.receptor && <p>Lo recibe {p.receptor.nombre}, {p.receptor.telefono}</p>}
        {!esRecoger(p) && <p>{p.clienteDireccion} ({p.distanciaKm} km)</p>}
      </div>
      {(p.motivoRechazo ?? p.motivoCancelacion) && <p className="nota">Motivo: {p.motivoRechazo ?? p.motivoCancelacion}</p>}
      {p.impago && <p><strong>El cliente no pagó</strong></p>}
      {p.requiereEdad && <p>Lleva alcohol{p.edadRevisadaEn ? ': quien lo entregó confirmó la edad' : ''}</p>}
      {p.menor && <p><strong>No se entregó: es menor de edad o no se identificó</strong></p>}
      {p.ausente && <p><strong>El cliente no salió: el repartidor le avisó y lo esperó</strong></p>}
      {p.metodoPago === 'TARJETA' && <p>Tarjeta: {textoEstadoPago(p.estadoPago)}</p>}
      {p.causaCancelacion && <p>No se entregó: {textoCausa(p.causaCancelacion).toLowerCase()}</p>}
      {p.quitados && <p>El negocio quitó por agotado: {p.quitados.productos.map((x) => `${x.cantidad} × ${x.nombre}`).join(', ')}. El cliente paga {formatoPesos(p.quitados.diferenciaCentavos)} menos.</p>}
      {p.quitados?.devolucionPendiente && <Aviso tipo="error">Falta devolverle {formatoPesos(p.quitados.aTarjetaCentavos)} a su tarjeta por lo agotado. Pedimo lo reintenta cada 10 minutos.</Aviso>}
      {p.cargo && <p>Pagó {formatoPesos(p.cargo.cargoCentavos)} por cancelar. Se le devuelven {formatoPesos(p.cargo.devolucionCentavos)}.</p>}
      {p.porResolver && <ResolverCancelacion pedido={p} resolver={(causa, motivo) => resolver(p.id, causa, motivo)} />}
      {['ASIGNADO', 'RECOGIDO'].includes(p.estado) && <Destrabar pedido={p} destrabar={(accion, motivo) => destrabar(p.id, accion, motivo)} />}
      {p.sinRepartidor && <Aviso>Nadie lo ha tomado. Llama a un repartidor para que se active y lo tome.</Aviso>}
      {p.reembolsoPendiente && (
        <Aviso tipo="error">
          Falta devolverle {p.cargo ? formatoPesos(p.cargo.devolucionCentavos - p.cargo.aSaldoCentavos) : 'el pago'} a la tarjeta del cliente. Pedimo lo reintenta cada 10 minutos. Si sigue igual, devuélvelo desde tu cuenta de Mercado Pago.
        </Aviso>
      )}
      <dl className="montos">
        <dt>Productos</dt>
        <dd>{formatoPesos(p.montoComidaCentavos)}</dd>
        <dt>Envío</dt>
        <dd>{formatoPesos(p.tarifaClienteCentavos)}</dd>
        <CargosApp {...p} />
        <dt>Total del cliente</dt>
        <dd>{formatoPesos(p.totalClienteCentavos)}</dd>
        <Renglones filas={[['De ello, pagado con su saldo', p.saldoUsadoCentavos], ['Pedimo le cubre al negocio', p.compensacionCentavos]]} />
      </dl>
      {p.claveBloqueada && (
        <>
          <Aviso tipo="error">Clave bloqueada tras {p.intentosClave} intentos incorrectos.</Aviso>
          {p.estado === (esRecoger(p) ? 'PENDIENTE' : 'RECOGIDO') && (
            <Confirmacion
              textoAbrir="Desbloquear clave"
              pregunta={`${esRecoger(p) ? 'El negocio' : 'El repartidor'} podrá intentar de nuevo. La clave del cliente no cambia.`}
              textoConfirmar="Confirmar desbloqueo"
              alConfirmar={() => desbloquear(p.id)}
            />
          )}
        </>
      )}
      {/* Sin mensaje, la clave la dicta el negocio. */}
      {p.mensaje && EN_CURSO.includes(p.estado) && (
        <>
          <p>Mensaje al cliente: {textoMensaje(p.mensaje)}</p>
          <VerClave consultar={(motivo) => api.verClave(p.id, motivo)} />
        </>
      )}
      {ESTADOS_RECLAMABLES.includes(p.estado) && <NuevoReclamo api={api} pedidoId={p.id} />}
    </li>
  )
}

export default function PedidosAdmin({ api }) {
  const [dia, setDia] = useState(() => diaLocal(new Date()))
  const consulta = useConsulta(useCallback(() => api.obtenerPedidos(dia), [api, dia]), { enVivo: true })
  // De cualquier día: no se deben perder de vista al cambiar la fecha.
  const pendientes = useConsulta(api.obtenerPendientes, { enVivo: true })
  const recargar = () => {
    consulta.recargar()
    pendientes.recargar()
  }

  async function resolver(id, causa, motivo) {
    await api.resolverPedido(id, causa, motivo)
    recargar()
  }
  async function destrabar(id, accion, motivo) {
    await api.destrabarPedido(id, accion, motivo)
    recargar()
  }
  async function desbloquear(id) {
    await api.desbloquearPedido(id)
    recargar()
  }

  return (
    <>
      {(pendientes.datos?.length > 0 || pendientes.error) && (
        <section className="contenido" aria-label="Necesitan tu atención">
          <h2>Necesitan tu atención</h2>
          <ConConsulta consulta={pendientes}>
            {(pedidos) => (
              <ul className="lista rejilla">
                {pedidos.map((p) => <Pedido key={p.id} api={api} pedido={p} desbloquear={desbloquear} resolver={resolver} destrabar={destrabar} />)}
              </ul>
            )}
          </ConConsulta>
        </section>
      )}
      <label htmlFor="dia-admin">Día</label>
      <input id="dia-admin" type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
      <ConConsulta consulta={consulta}>
        {(datos) => (
          <>
            {!consulta.error && (
              <button type="button" className="boton boton-secundario" onClick={recargar}>Actualizar lista</button>
            )}
            {datos.pedidos.length === 0 && <Vacio icono="pedidos">No hay pedidos de este día.</Vacio>}
            {datos.pedidos.length > 0 && (
              <>
                <section className="tarjeta" aria-label="Resumen">
                  <h2>{contarPedidos(datos.pedidos.length)}</h2>
                  <dl className="conteos">
                    {Object.entries(datos.porEstado).filter(([, n]) => n > 0).map(([estado, n]) => (
                      <div key={estado}>
                        <dt>{textoEstadoPedido(estado)}</dt>
                        <dd>{n}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
                <ul className="lista rejilla">
                  {/* Los que necesitan atención ya están arriba, completos. */}
                  {datos.pedidos.filter((p) => !p.porResolver && !p.sinRepartidor && !p.atorado && !p.reembolsoPendiente).map((p) => (
                    <Pedido key={p.id} api={api} pedido={p} desbloquear={desbloquear} resolver={resolver} destrabar={destrabar} />
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </ConConsulta>
    </>
  )
}
