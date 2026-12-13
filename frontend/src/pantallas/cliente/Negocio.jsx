import { useCallback, useState } from 'react'
import { catalogo } from '../../cliente/api.js'
import { agregar, ahorroCentavos, cambiarCantidad, cantidadDe, contarProductos, esDeOtroNegocio, MAX_CANTIDAD, subtotalCentavos } from '../../cliente/carrito.js'
import Aviso from '../../componentes/Aviso.jsx'
import BarraAccion from '../../componentes/BarraAccion.jsx'
import Cantidad from '../../componentes/Cantidad.jsx'
import FotoCatalogo from '../../componentes/FotoCatalogo.jsx'
import Icono from '../../componentes/Icono.jsx'
import Precio from '../../componentes/Precio.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { textoApertura } from '../../restaurante/horario.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { INICIO_CLIENTE } from '../../rutas.js'
import EstadoConsulta from '../restaurante/EstadoConsulta.jsx'
import { Anuncio, Apertura, Condiciones } from './TarjetaNegocio.jsx'

/** @param carrito si es de otro negocio, agregar pide confirmar antes de vaciarlo */
function Producto({ producto: p, negocio, carrito, setCarrito }) {
  const [confirmando, setConfirmando] = useState(false)
  const ajeno = esDeOtroNegocio(carrito, negocio.id)
  const cantidad = ajeno ? 0 : cantidadDe(carrito, p.id)
  const sumar = () => setCarrito(agregar(carrito, negocio, p))

  return (
    <li className="tarjeta">
      <div className="producto">
        <div className="producto-datos">
          <h3>{p.nombre}</h3>
          {p.descripcion && <p className="nota">{p.descripcion}</p>}
          <Precio {...p} />
        </div>
        {p.imagen && <FotoCatalogo ruta={p.imagen} className="miniatura" />}
      </div>
      {confirmando && ajeno && (
        <div className="formulario" role="group" aria-label="Cambiar de negocio">
          <p>Tu carrito tiene productos de {carrito.negocio.nombre}. Solo se puede pedir a un negocio a la vez.</p>
          <div className="botones">
            <button type="button" className="boton boton-secundario" onClick={() => setConfirmando(false)}>Conservarlo</button>
            <button type="button" className="boton" autoFocus onClick={sumar}>Vaciar y agregar</button>
          </div>
        </div>
      )}
      {negocio.abierto && cantidad > 0 && (
        <Cantidad nombre={p.nombre} valor={cantidad} maximo={MAX_CANTIDAD} alCambiar={(n) => setCarrito(cambiarCantidad(carrito, p.id, n))} />
      )}
      {negocio.abierto && cantidad === 0 && !(confirmando && ajeno) && (
        <button
          type="button"
          className="boton boton-secundario"
          aria-label={`Agregar ${p.nombre}`}
          onClick={() => (ajeno ? setConfirmando(true) : sumar())}
        >
          Agregar
        </button>
      )}
    </li>
  )
}

/** Menú de un negocio. Cerrado se puede ver, pero no pedir. */
export default function Negocio({ negocioId, carrito, setCarrito }) {
  const consulta = useConsulta(useCallback(() => catalogo.obtenerNegocio(negocioId), [negocioId]))
  const n = consulta.datos
  const conProductos = carrito.negocio?.id === negocioId
  const faltaMinimo = conProductos && n ? n.pedidoMinimoCentavos - subtotalCentavos(carrito) - ahorroCentavos(carrito) : 0

  return (
    <>
      <a className="volver" href={INICIO_CLIENTE}><Icono nombre="volver" />Ver todos los negocios</a>
      <EstadoConsulta consulta={consulta} />
      {n && (
        <>
          <section className="tarjeta" aria-label={n.nombre}>
            {n.portada && <FotoCatalogo ruta={n.portada} className="portada" />}
            <div className="fila">
              {n.logo && <FotoCatalogo ruta={n.logo} className="logo-negocio" />}
              <h2 className="crece">{n.nombre}</h2>
              <Apertura negocio={n} />
            </div>
            <Anuncio negocio={n} />
            <Condiciones negocio={n} />
            <p className="nota">{n.direccion}</p>
            {!n.abierto && <Aviso>Ahora no recibe pedidos. {textoApertura(n.abre)}</Aviso>}
          </section>
          {n.secciones.length === 0 && <Vacio icono="menu">Este negocio todavía no tiene productos.</Vacio>}
          {n.secciones.map((s) => (
            <section key={s.nombre} className="contenido" aria-label={s.nombre}>
              <h2>{s.nombre}</h2>
              <ul className="lista rejilla">
                {s.productos.map((p) => <Producto key={p.id} producto={p} negocio={n} carrito={carrito} setCarrito={setCarrito} />)}
              </ul>
            </section>
          ))}
        </>
      )}
      {conProductos && (
        <BarraAccion>
          {faltaMinimo > 0 && <p className="nota">Te faltan {formatoPesos(faltaMinimo)} para el pedido mínimo.</p>}
          <a className="boton" href="#/c/carrito">Ver carrito ({contarProductos(carrito)}) · {formatoPesos(subtotalCentavos(carrito))}</a>
        </BarraAccion>
      )}
    </>
  )
}
