import { useCallback, useState } from 'react'
import { diaLocal } from '../../cierre.js'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import Aviso from '../../componentes/Aviso.jsx'
import TarjetaPedido from '../../componentes/TarjetaPedido.jsx'
import { porAceptarPrimero, textoEstadoPedido } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import EstadoConsulta from './EstadoConsulta.jsx'

export default function PedidosDelDia({ api }) {
  const [dia, setDia] = useState(() => diaLocal(new Date()))
  const consulta = useConsulta(useCallback(() => api.obtenerPedidos(dia), [api, dia]), { enVivo: true })
  const pedidos = consulta.datos && porAceptarPrimero(consulta.datos)
  const porAceptar = pedidos?.filter((p) => p.estado === 'POR_CONFIRMAR').length ?? 0

  return (
    <>
      <label htmlFor="dia-pedidos">Día</label>
      <input id="dia-pedidos" type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
      <EstadoConsulta consulta={consulta} />
      {pedidos && !consulta.error && (
        <button type="button" className="boton boton-secundario" onClick={consulta.recargar}>Actualizar lista</button>
      )}
      {pedidos?.length === 0 && (
        <Vacio icono="pedidos">No hay pedidos de este día. <a href="#/restaurante/nuevo">Registrar un pedido</a></Vacio>
      )}
      {porAceptar > 0 && (
        <Aviso role="status">
          {porAceptar === 1 ? 'Tienes 1 pedido por aceptar.' : `Tienes ${porAceptar} pedidos por aceptar.`} Responde pronto: si tardas, se rechaza solo, y con 2 seguidos se cierra tu negocio en la app.
        </Aviso>
      )}
      <div className="rejilla">
        {pedidos?.map((p) => (
          <TarjetaPedido
            key={p.id}
            href={`#/restaurante/pedidos/${p.id}`}
            id={p.id}
            estado={p.estado}
            textoEstado={textoEstadoPedido(p.estado)}
            destino={`${p.clienteNombre}, ${p.clienteDireccion}`}
            etiquetaMonto="Productos"
            monto={formatoPesos(p.montoComidaCentavos)}
          />
        ))}
      </div>
    </>
  )
}
