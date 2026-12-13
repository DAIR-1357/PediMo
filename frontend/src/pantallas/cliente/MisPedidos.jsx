import TarjetaPedido from '../../componentes/TarjetaPedido.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { etapaCliente } from '../../etapas.js'
import { formatoPesos } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { INICIO_CLIENTE } from '../../rutas.js'
import EstadoConsulta from '../restaurante/EstadoConsulta.jsx'
import VolverAPedir from './VolverAPedir.jsx'

export default function MisPedidos({ api, carrito, alRearmar }) {
  const consulta = useConsulta(api.obtenerPedidos)
  const pedidos = consulta.datos
  return (
    <>
      <EstadoConsulta consulta={consulta} />
      {pedidos && !consulta.error && (
        <button type="button" className="boton boton-secundario" onClick={consulta.recargar}>Actualizar lista</button>
      )}
      {pedidos?.length === 0 && <Vacio icono="pedidos">Todavía no has pedido nada. <a href={INICIO_CLIENTE}>Ver negocios</a></Vacio>}
      <div className="rejilla">
        {pedidos?.map((p) => (
          <div key={p.id} className="contenido">
            <TarjetaPedido
              href={`#/c/pedido/${p.id}`}
              id={p.id}
              estado={p.estado}
              textoEstado={p.estado === 'RECHAZADO' ? 'No aceptado' : etapaCliente(p).texto}
              origen={p.negocio.nombre}
              destino={p.destino.direccion}
              etiquetaMonto="Total"
              monto={formatoPesos(p.totalCentavos)}
            />
            <VolverAPedir pedido={p} carrito={carrito} alRearmar={alRearmar} />
          </div>
        ))}
      </div>
    </>
  )
}
