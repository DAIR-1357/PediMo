import Estado from '../../componentes/Estado.jsx'
import FotoCatalogo from '../../componentes/FotoCatalogo.jsx'
import { formatoPesos } from '../../formato.js'
import { textoApertura } from '../../restaurante/horario.js'

/** "25–35 min · Envío desde $20.00 · Mínimo $100.00" */
export function Condiciones({ negocio: n }) {
  return (
    <p className="nota">
      {n.tiempoMin}–{n.tiempoMax} min{n.envioDesdeCentavos !== null && ` · Envío desde ${formatoPesos(n.envioDesdeCentavos)}`}
      {n.pedidoMinimoCentavos > 0 && ` · Mínimo ${formatoPesos(n.pedidoMinimoCentavos)}`}
    </p>
  )
}

export function Apertura({ negocio: n }) {
  return <Estado valor={n.abierto ? 'ACTIVO' : 'SUSPENDIDO'}>{n.abierto ? 'Abierto' : 'Cerrado'}</Estado>
}

export default function TarjetaNegocio({ negocio: n }) {
  return (
    <a className="tarjeta tarjeta-enlace tarjeta-negocio" href={`#/c/negocio/${n.id}`}>
      <FotoCatalogo ruta={n.portada ?? n.logo} icono="tienda" className="portada" />
      <div className="fila">
        <strong>{n.nombre}</strong>
        <Apertura negocio={n} />
      </div>
      {n.categoria && <p className="nota">{n.categoria.nombre}</p>}
      <Condiciones negocio={n} />
      {!n.abierto && textoApertura(n.abre) && <p>{textoApertura(n.abre)}</p>}
    </a>
  )
}
