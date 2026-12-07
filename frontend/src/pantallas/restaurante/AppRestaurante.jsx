import { useState } from 'react'
import { crearApiRestaurante } from '../../restaurante/api.js'
import { irA } from '../../rutas.js'
import { EVENTO_ENTRAR } from '../../sesion.js'
import { RenovarAcceso } from '../Acceso.jsx'
import Cuenta from '../Cuenta.jsx'
import DetallePedido from './DetallePedido.jsx'
import NuevoPedido from './NuevoPedido.jsx'
import PedidosDelDia from './PedidosDelDia.jsx'
import PerfilNegocio from './PerfilNegocio.jsx'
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

/** Pantallas del restaurante (#/restaurante/...), con su sesión: { id, token }. */
export default function AppRestaurante({ ruta: { pantalla, ...resto }, sesion, releer, cerrar }) {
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
        <a href="#/restaurante/configuracion">Negocio {sesion.id}</a>
      </header>
      <main>
        {/* La pantalla sigue abierta debajo: no se pierde un pedido a medio registrar ni su protección contra duplicados. */}
        {sesion.token === null && (
          <RenovarAcceso rol="restaurante" id={sesion.id} aviso="Tu sesión venció. Escribe tu contraseña para continuar." alEntrar={alVolverAEntrar} />
        )}
        {pantalla === 'configuracion' ? (
          <Cuenta nombre={`Negocio ${sesion.id}`} alSalir={alSalir}>
            <PerfilNegocio key={sesion.id} restauranteId={sesion.id} alPerderAcceso={releer} />
          </Cuenta>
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
