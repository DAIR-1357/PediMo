import { useCallback, useState } from 'react'
import { diaLocal } from '../../cierre.js'
import { formatoPesos } from '../../formato.js'
import { textoEstadoPedido } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import EstadoConsulta from './EstadoConsulta.jsx'

export default function PedidosDelDia({ api }) {
  const [dia, setDia] = useState(() => diaLocal(new Date()))
  const consulta = useConsulta(useCallback(() => api.obtenerPedidos(dia), [api, dia]))
  const pedidos = consulta.datos

  return (
    <>
      <label htmlFor="dia-pedidos">Día</label>
      <input id="dia-pedidos" type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
      <EstadoConsulta consulta={consulta} />
      {pedidos && !consulta.error && (
        <button type="button" className="boton boton-secundario" onClick={consulta.recargar}>Actualizar lista</button>
      )}
      {pedidos?.length === 0 && (
        <p className="vacio">No hay pedidos de este día. <a href="#/restaurante/nuevo">Registrar un pedido</a></p>
      )}
      {pedidos?.map((p) => (
        <a key={p.id} className="tarjeta tarjeta-enlace" href={`#/restaurante/pedidos/${p.id}`}>
          <span className="fila">
            <strong>Pedido {p.id}</strong>
            <span className="estado">{textoEstadoPedido(p.estado)}</span>
          </span>
          <span>{p.clienteNombre}, {p.clienteDireccion}</span>
          <span className="fila">
            <span>Productos</span>
            <strong>{formatoPesos(p.montoComidaCentavos)}</strong>
          </span>
        </a>
      ))}
    </>
  )
}
