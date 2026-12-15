import { useCallback, useState } from 'react'
import { catalogo } from '../../cliente/api.js'
import { agregar, ahorroCentavos, cambiarCantidad, cantidadDe, claveDe, contarProductos, esDeOtroNegocio, MAX_CANTIDAD, subtotalCentavos } from '../../cliente/carrito.js'
import Aviso from '../../componentes/Aviso.jsx'
import BarraAccion from '../../componentes/BarraAccion.jsx'
import BotonFavorito from '../../componentes/BotonFavorito.jsx'
import Calificacion from '../../componentes/Calificacion.jsx'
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
import ElegirOpciones from './ElegirOpciones.jsx'
import { Anuncio, Apertura, Condiciones } from './TarjetaNegocio.jsx'

/** @param carrito si es de otro negocio, agregar pide confirmar antes de vaciarlo */
function Producto({ producto: p, negocio, carrito, setCarrito }) {
  const [eligiendo, setEligiendo] = useState(false)
  const [porAgregar, setPorAgregar] = useState(null) // opciones que esperan a que confirme vaciar el carrito
  const ajeno = esDeOtroNegocio(carrito, negocio.id)
  const cantidad = ajeno ? 0 : cantidadDe(carrito, p.id)
  const conOpciones = p.grupos.length > 0
  const sePuedePedir = p.fueraDeHorario ? p.fueraDeHorario.programable : negocio.abierto || negocio.programable
  const maximo = Math.min(MAX_CANTIDAD, p.quedan ?? MAX_CANTIDAD)
  const confirmando = porAgregar !== null && ajeno

  function sumar(opciones) {
    setCarrito(agregar(carrito, negocio, p, opciones))
    setPorAgregar(null)
  }

  function elegir(opciones) {
    setEligiendo(false)
    if (ajeno) setPorAgregar(opciones)
    else sumar(opciones)
  }

  return (
    <li className="tarjeta">
      <div className="producto">
        <div className="producto-datos">
          <h3>{p.nombre}</h3>
          {p.descripcion && <p className="nota">{p.descripcion}</p>}
          {p.esAlcohol && <p className="nota">Solo mayores de 18 años</p>}
          {p.fueraDeHorario && <p className="nota">{p.fueraDeHorario.texto}{p.fueraDeHorario.programable && '. Puedes programarlo'}</p>}
          {p.quedan !== null && <p className="nota">{p.quedan === 1 ? 'Queda 1' : `Quedan ${p.quedan}`}</p>}
          <Precio {...p} />
        </div>
        {p.imagen && <FotoCatalogo ruta={p.imagen} className="miniatura" />}
      </div>
      {confirmando && (
        <div className="formulario" role="group" aria-label="Cambiar de negocio">
          <p>Tu carrito tiene productos de {carrito.negocio.nombre}. Solo se puede pedir a un negocio a la vez.</p>
          <div className="botones">
            <button type="button" className="boton boton-secundario" onClick={() => setPorAgregar(null)}>Conservarlo</button>
            <button type="button" className="boton" autoFocus onClick={() => sumar(porAgregar)}>Vaciar y agregar</button>
          </div>
        </div>
      )}
      {sePuedePedir && eligiendo && <ElegirOpciones producto={p} alElegir={elegir} alCancelar={() => setEligiendo(false)} />}
      {conOpciones && cantidad > 0 && <p className="nota">En tu carrito: {cantidad}</p>}
      {sePuedePedir && !conOpciones && cantidad > 0 && (
        <Cantidad nombre={p.nombre} valor={cantidad} maximo={maximo} alCambiar={(n) => setCarrito(cambiarCantidad(carrito, claveDe(p), n))} />
      )}
      {sePuedePedir && (conOpciones ? cantidad < maximo : cantidad === 0) && !confirmando && !eligiendo && (
        <button
          type="button"
          className="boton boton-secundario"
          aria-label={`Agregar ${p.nombre}`}
          onClick={() => (conOpciones ? setEligiendo(true) : elegir([]))}
        >
          Agregar
        </button>
      )}
    </li>
  )
}

/** Menú de un negocio. Cerrado se puede ver, y pedir solo si hoy todavía se puede programar. @param favoritos de useFavoritos(), o null */
export default function Negocio({ negocioId, favoritos, carrito, setCarrito }) {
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
            {n.calificacion && <Calificacion {...n.calificacion} />}
            <Anuncio negocio={n} />
            <Condiciones negocio={n} />
            <p className="nota">{n.direccion}</p>
            {favoritos && <BotonFavorito negocio={n} favoritos={favoritos} />}
            {!n.abierto && (
              <Aviso>
                {n.programable ? `Ahora está cerrado. ${textoApertura(n.abre) ?? ''}. Puedes programar tu pedido para hoy.` : <>Ahora no recibe pedidos. {textoApertura(n.abre)}</>}
              </Aviso>
            )}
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
