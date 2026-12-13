import Estado from './Estado.jsx'

/**
 * Pedido en una lista. Con href toda la tarjeta es un enlace; sin él, children lleva su botón.
 * @param estado valor del servidor; da el color de la etiqueta
 * @param textoEstado sin él no hay etiqueta
 * @param insignia texto corto que lo distingue de los demás (opcional)
 * @param origen dónde se recoge (opcional)
 */
export default function TarjetaPedido({ href, id, estado, textoEstado, insignia, origen, destino, etiquetaMonto, monto, children }) {
  const Tarjeta = href ? 'a' : 'article'
  const Titulo = href ? 'strong' : 'h2'
  return (
    <Tarjeta className={href ? 'tarjeta tarjeta-enlace tarjeta-pedido' : 'tarjeta tarjeta-pedido'} href={href}>
      <div className="fila">
        <Titulo className="tarjeta-pedido-titulo">Pedido {id}</Titulo>
        {insignia && <span className="etiqueta-promocion">{insignia}</span>}
        {textoEstado && <Estado valor={estado}>{textoEstado}</Estado>}
      </div>
      <div className="recorrido">
        {origen && <p className="recorrido-origen">{origen}</p>}
        <p className="recorrido-destino">{destino}</p>
      </div>
      <div className="fila tarjeta-pedido-monto">
        <span>{etiquetaMonto}</span>
        <strong>{monto}</strong>
      </div>
      {children}
    </Tarjeta>
  )
}
