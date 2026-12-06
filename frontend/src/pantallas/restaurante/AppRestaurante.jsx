import { useState } from 'react'
import { crearApiRestaurante } from '../../restaurante/api.js'
import { leerRestauranteId } from '../../restaurante/identidad.js'
import { irA } from '../../rutas.js'
import ConfiguracionRestaurante from './ConfiguracionRestaurante.jsx'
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

function Pantalla({ ruta, restauranteId }) {
  const [api] = useState(() => crearApiRestaurante(restauranteId))
  if (ruta.pantalla === 'nuevo') return <NuevoPedido api={api} />
  if (ruta.pantalla === 'ventas') return <Ventas api={api} />
  if (ruta.pantalla === 'reclamos') return <Reclamos api={api} />
  if (ruta.pantalla === 'detalle') return <DetallePedido key={ruta.pedidoId} api={api} pedidoId={ruta.pedidoId} />
  return <PedidosDelDia api={api} />
}

/** Pantallas del restaurante (#/restaurante/...). Sin restaurante configurado, solo se ve la configuración. */
export default function AppRestaurante({ ruta }) {
  const [restauranteId, setRestauranteId] = useState(() => leerRestauranteId())
  const pantalla = restauranteId === null ? 'configuracion' : ruta.pantalla
  const pestanaActiva = pantalla === 'detalle' ? 'pedidos' : pantalla

  function alGuardar(id) {
    setRestauranteId(id)
    irA('#/restaurante/pedidos')
  }

  return (
    <div className="app">
      <header className="encabezado">
        <h1>{TITULOS[pantalla]}</h1>
        {restauranteId !== null && <a href="#/restaurante/configuracion">Restaurante {restauranteId}</a>}
      </header>
      <main>
        {pantalla === 'configuracion' ? (
          <ConfiguracionRestaurante restauranteId={restauranteId} alGuardar={alGuardar} />
        ) : (
          <Pantalla key={restauranteId} ruta={ruta} restauranteId={restauranteId} />
        )}
      </main>
      {restauranteId !== null && (
        <nav className="pestanas pestanas-restaurante" aria-label="Principal">
          {PESTANAS.map(([nombre, texto]) => (
            <a key={nombre} href={`#/restaurante/${nombre}`} aria-current={nombre === pestanaActiva ? 'page' : undefined}>
              {texto}
            </a>
          ))}
        </nav>
      )}
    </div>
  )
}
