import { useState } from 'react'
import { crearApiRestaurante } from '../../restaurante/api.js'
import { irA } from '../../rutas.js'
import { EVENTO_ENTRAR } from '../../sesion.js'
import { AccesoConPin } from '../Acceso.jsx'
import Cuenta from '../Cuenta.jsx'
import { useSesion } from '../useSesion.js'
import DetallePedido from './DetallePedido.jsx'
import NuevoPedido from './NuevoPedido.jsx'
import PedidosDelDia from './PedidosDelDia.jsx'
import Reclamos from './Reclamos.jsx'
import Ventas from './Ventas.jsx'

const TITULOS = {
  pedidos: 'Pedidos del día',
  detalle: 'Pedido',
  nuevo: 'Nuevo pedido',
  ventas: 'Ventas y corte',
  reclamos: 'Reclamos',
  configuracion: 'Configuración',
}
const PESTANAS = [
  ['pedidos', 'Pedidos'],
  ['nuevo', 'Nuevo'],
  ['ventas', 'Ventas'],
  ['reclamos', 'Reclamos'],
]

function Pantalla({ ruta, restauranteId, alPerderAcceso }) {
  const [api] = useState(() => crearApiRestaurante(restauranteId, { alPerderAcceso }))
  if (ruta.pantalla === 'nuevo') return <NuevoPedido api={api} />
  if (ruta.pantalla === 'ventas') return <Ventas api={api} />
  if (ruta.pantalla === 'reclamos') return <Reclamos api={api} />
  if (ruta.pantalla === 'detalle') return <DetallePedido key={ruta.pedidoId} api={api} pedidoId={ruta.pedidoId} />
  return <PedidosDelDia api={api} />
}

/** Pantallas del restaurante (#/restaurante/...). Sin sesión, toda ruta muestra el acceso. */
export default function AppRestaurante({ ruta: { pantalla, ...resto } }) {
  const { sesion, releer, cerrar } = useSesion('restaurante')

  if (sesion === null) {
    return (
      <div className="app">
        <header className="encabezado"><h1>Restaurante</h1></header>
        <main><AccesoConPin rol="restaurante" alEntrar={releer} /></main>
      </div>
    )
  }

  const pestanaActiva = pantalla === 'detalle' ? 'pedidos' : pantalla

  function alVolverAEntrar() {
    releer()
    window.dispatchEvent(new Event(EVENTO_ENTRAR))
  }

  function alSalir() {
    irA('#/restaurante/pedidos')
    cerrar()
  }

  return (
    <div className="app">
      <header className="encabezado">
        <h1>{TITULOS[pantalla]}</h1>
        <a href="#/restaurante/configuracion">Restaurante {sesion.id}</a>
      </header>
      <main>
        {/* La pantalla sigue abierta debajo: no se pierde un pedido a medio registrar ni su protección contra duplicados. */}
        {sesion.token === null && (
          <AccesoConPin rol="restaurante" id={sesion.id} aviso="Tu sesión venció. Escribe tu PIN para continuar." alEntrar={alVolverAEntrar} />
        )}
        {pantalla === 'configuracion' ? (
          <Cuenta nombre={`Restaurante ${sesion.id}`} alSalir={alSalir} />
        ) : (
          <Pantalla key={sesion.id} ruta={{ pantalla, ...resto }} restauranteId={sesion.id} alPerderAcceso={releer} />
        )}
      </main>
      <nav className="pestanas pestanas-restaurante" aria-label="Principal">
        {PESTANAS.map(([nombre, texto]) => (
          <a key={nombre} href={`#/restaurante/${nombre}`} aria-current={nombre === pestanaActiva ? 'page' : undefined}>
            {texto}
          </a>
        ))}
      </nav>
    </div>
  )
}
