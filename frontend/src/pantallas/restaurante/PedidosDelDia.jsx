import { useCallback, useState } from 'react'
import { diaLocal } from '../../cierre.js'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoHora, formatoPesos } from '../../formato.js'
import Aviso from '../../componentes/Aviso.jsx'
import TarjetaPedido from '../../componentes/TarjetaPedido.jsx'
import { separarPedidos, textoEstadoDe } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import EstadoConsulta from './EstadoConsulta.jsx'

function Lista({ pedidos }) {
  return (
    <div className="rejilla">
      {pedidos.map((p) => (
        <TarjetaPedido
          key={p.id}
          href={`#/restaurante/pedidos/${p.id}`}
          id={p.id}
          estado={p.estado}
          textoEstado={textoEstadoDe(p)}
          destino={`${p.clienteNombre}, ${p.clienteDireccion}`}
          etiquetaMonto="Productos"
          monto={formatoPesos(p.montoComidaCentavos)}
        >
          {p.programadoPara && <p><strong>Para las {formatoHora(p.programadoPara)}</strong></p>}
        </TarjetaPedido>
      ))}
    </div>
  )
}

export default function PedidosDelDia({ api }) {
  const [dia, setDia] = useState(() => diaLocal(new Date()))
  const consulta = useConsulta(useCallback(() => api.obtenerPedidos(dia), [api, dia]), { enVivo: true })
  const { pedidos, programados } = separarPedidos(consulta.datos ?? [])
  const porAceptar = pedidos.filter((p) => p.estado === 'POR_CONFIRMAR').length

  return (
    <>
      <label htmlFor="dia-pedidos">Día</label>
      <input id="dia-pedidos" type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
      <EstadoConsulta consulta={consulta} />
      {consulta.datos && !consulta.error && (
        <button type="button" className="boton boton-secundario" onClick={consulta.recargar}>Actualizar lista</button>
      )}
      {consulta.datos?.length === 0 && (
        <Vacio icono="pedidos">No hay pedidos de este día. <a href="#/restaurante/nuevo">Registrar un pedido</a></Vacio>
      )}
      {porAceptar > 0 && (
        <Aviso role="status">
          {porAceptar === 1 ? 'Tienes 1 pedido por aceptar.' : `Tienes ${porAceptar} pedidos por aceptar.`} Responde pronto: si tardas, se rechaza solo, y con 2 seguidos se cierra tu negocio en la app.
        </Aviso>
      )}
      <Lista pedidos={pedidos} />
      {programados.length > 0 && (
        <section className="contenido" aria-labelledby="titulo-programados">
          <h2 id="titulo-programados">Programados para más tarde</h2>
          <Lista pedidos={programados} />
        </section>
      )}
    </>
  )
}
