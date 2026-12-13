import Calificacion from '../../componentes/Calificacion.jsx'
import Estado from '../../componentes/Estado.jsx'
import FotoCatalogo from '../../componentes/FotoCatalogo.jsx'
import { formatoPesos } from '../../formato.js'
import { textoApertura } from '../../restaurante/horario.js'
import { textoAnuncio } from '../../restaurante/promociones.js'

/** "25–35 min · Envío desde $20.00 · Mínimo $100.00 · Puedes recoger" */
export function Condiciones({ negocio: n }) {
  return (
    <p className="nota">
      {n.tiempoMin}–{n.tiempoMax} min{n.envioDesdeCentavos !== null && ` · Envío desde ${formatoPesos(n.envioDesdeCentavos)}`}
      {n.pedidoMinimoCentavos > 0 && ` · Mínimo ${formatoPesos(n.pedidoMinimoCentavos)}`}
      {n.recoger && ' · Puedes recoger'}
    </p>
  )
}

export function Anuncio({ negocio: n }) {
  const texto = textoAnuncio(n.promocion)
  return texto && <p><span className="etiqueta-promocion">{texto}</span></p>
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
      {n.calificacion && <Calificacion {...n.calificacion} />}
      <Anuncio negocio={n} />
      {n.categoria && <p className="nota">{n.categoria.nombre}</p>}
      <Condiciones negocio={n} />
      {!n.abierto && textoApertura(n.abre) && <p>{textoApertura(n.abre)}{n.programable && ' · Puedes programar'}</p>}
    </a>
  )
}
