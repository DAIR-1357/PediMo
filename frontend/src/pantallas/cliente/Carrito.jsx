import { ahorroCentavos, CARRITO_VACIO, cambiarCantidad, cambiarNotas, claveDe, MAX_CANTIDAD, subtotalCentavos } from '../../cliente/carrito.js'
import Aviso from '../../componentes/Aviso.jsx'
import BarraAccion from '../../componentes/BarraAccion.jsx'
import Campo from '../../componentes/Campo.jsx'
import Cantidad from '../../componentes/Cantidad.jsx'
import Icono from '../../componentes/Icono.jsx'
import Opciones from '../../componentes/Opciones.jsx'
import Precio from '../../componentes/Precio.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { textoOpciones } from '../../opciones.js'
import { INICIO_CLIENTE } from '../../rutas.js'
import Confirmacion from '../admin/Confirmacion.jsx'

const MAX_NOTAS = 140 // el mismo límite del servidor

/** @param aviso lo que cambió al volver a pedir, o null */
export default function Carrito({ carrito, setCarrito, aviso }) {
  const { negocio, productos } = carrito
  if (negocio === null) {
    return <Vacio icono="carrito">Tu carrito está vacío. <a href={INICIO_CLIENTE}>Ver negocios</a></Vacio>
  }
  return (
    <>
      <a className="volver" href={`#/c/negocio/${negocio.id}`}><Icono nombre="volver" />Agregar más de {negocio.nombre}</a>
      {aviso && <Aviso role="status">{aviso}</Aviso>}
      <ul className="lista rejilla">
        {productos.map((p) => (
          <li key={claveDe(p)} className="tarjeta">
            <div className="fila">
              <h2>{p.nombre}</h2>
              <Precio precioCentavos={p.precioCentavos * p.cantidad} precioListaCentavos={p.precioListaCentavos ? p.precioListaCentavos * p.cantidad : null} />
            </div>
            <Opciones opciones={p.opciones} />
            <Cantidad nombre={[p.nombre, textoOpciones(p.opciones)].filter(Boolean).join(', ')} valor={p.cantidad} maximo={MAX_CANTIDAD} alCambiar={(n) => setCarrito(cambiarCantidad(carrito, claveDe(p), n))} />
            <Campo
              id={`notas-${claveDe(p)}`}
              etiqueta="Notas (opcional)"
              placeholder="Sin cebolla, bien cocido…"
              maxLength={MAX_NOTAS}
              autoComplete="off"
              value={p.notas}
              onChange={(e) => setCarrito(cambiarNotas(carrito, claveDe(p), e.target.value))}
            />
          </li>
        ))}
      </ul>
      <Confirmacion
        textoAbrir="Vaciar carrito"
        pregunta="Se quitarán todos los productos."
        textoConfirmar="Confirmar: vaciar"
        alConfirmar={() => setCarrito(CARRITO_VACIO)}
      />
      <BarraAccion>
        {ahorroCentavos(carrito) > 0 && <p className="fila nota"><span>Te ahorras</span><span>{formatoPesos(ahorroCentavos(carrito))}</span></p>}
        <p className="fila"><span>Productos, sin envío</span><strong>{formatoPesos(subtotalCentavos(carrito))}</strong></p>
        <a className="boton" href="#/c/confirmar">Continuar</a>
      </BarraAccion>
    </>
  )
}
