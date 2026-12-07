import { useCallback, useState } from 'react'
import { diaLocal } from '../../cierre.js'
import { formatoPesos } from '../../formato.js'
import { contarPedidos, textoEstadoPedido, textoMensaje } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import ConConsulta from './ConConsulta.jsx'
import Confirmacion from './Confirmacion.jsx'
import NuevoReclamo from './NuevoReclamo.jsx'
import VerClave from './VerClave.jsx'

const EN_CURSO = ['PENDIENTE', 'ASIGNADO', 'RECOGIDO']
const ESTADOS_RECLAMABLES = ['ENTREGADO', 'CANCELADO', 'DEVUELTO']

function Pedido({ api, pedido: p, desbloquear }) {
  return (
    <li className="tarjeta">
      <div className="fila">
        <h2>Pedido {p.id}</h2>
        <span className="estado">{textoEstadoPedido(p.estado)}</span>
      </div>
      <div>
        <p><strong>{p.restaurante.nombre}</strong></p>
        <p>{p.repartidor ? `Repartidor: ${p.repartidor.nombre}` : 'Sin repartidor'}</p>
        <p>{p.clienteNombre}, {p.clienteTelefono}</p>
        <p>{p.clienteDireccion} ({p.distanciaKm} km)</p>
      </div>
      {p.motivoCancelacion && <p className="nota">Motivo: {p.motivoCancelacion}</p>}
      <dl className="montos">
        <dt>Productos</dt>
        <dd>{formatoPesos(p.montoComidaCentavos)}</dd>
        <dt>Envío</dt>
        <dd>{formatoPesos(p.tarifaClienteCentavos)}</dd>
        <dt>Total del cliente</dt>
        <dd>{formatoPesos(p.totalClienteCentavos)}</dd>
      </dl>
      {p.claveBloqueada && (
        <>
          <p className="aviso aviso-error">Clave bloqueada tras {p.intentosClave} intentos incorrectos.</p>
          {p.estado === 'RECOGIDO' && (
            <Confirmacion
              textoAbrir="Desbloquear clave"
              pregunta="El repartidor podrá intentar de nuevo. La clave del cliente no cambia."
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
  const consulta = useConsulta(useCallback(() => api.obtenerPedidos(dia), [api, dia]))
  const { recargar } = consulta

  async function desbloquear(id) {
    await api.desbloquearPedido(id)
    recargar()
  }

  return (
    <>
      <label htmlFor="dia-admin">Día</label>
      <input id="dia-admin" type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
      <ConConsulta consulta={consulta}>
        {(datos) => (
          <>
            {!consulta.error && (
              <button type="button" className="boton boton-secundario" onClick={recargar}>Actualizar lista</button>
            )}
            {datos.pedidos.length === 0 && <p className="vacio">No hay pedidos de este día.</p>}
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
                  {datos.pedidos.map((p) => <Pedido key={p.id} api={api} pedido={p} desbloquear={desbloquear} />)}
                </ul>
              </>
            )}
          </>
        )}
      </ConConsulta>
    </>
  )
}
