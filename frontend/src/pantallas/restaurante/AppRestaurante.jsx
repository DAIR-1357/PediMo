import { useCallback, useState } from 'react'
import Encabezado from '../../componentes/Encabezado.jsx'
import MenuCuenta from '../../componentes/MenuCuenta.jsx'
import { crearApiRestaurante } from '../../restaurante/api.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { irA } from '../../rutas.js'
import { EVENTO_ENTRAR } from '../../sesion.js'
import { RenovarAcceso } from '../Acceso.jsx'
import DetallePedido from './DetallePedido.jsx'
import MenuNegocio from './MenuNegocio.jsx'
import NuevoPedido from './NuevoPedido.jsx'
import PedidosDelDia from './PedidosDelDia.jsx'
import PerfilNegocio from './PerfilNegocio.jsx'
import Reclamos from './Reclamos.jsx'
import Ventas from './Ventas.jsx'

const TITULOS = {
  pedidos: 'Pedidos del día',
  detalle: 'Pedido',
  nuevo: 'Nuevo pedido',
  menu: 'Menú',
  ventas: 'Ventas y corte',
  reclamos: 'Reclamos',
  perfil: 'Mi perfil',
}
const PESTANAS = [
  ['pedidos', 'Pedidos'],
  ['nuevo', 'Nuevo'],
  ['menu', 'Menú'],
  ['ventas', 'Ventas'],
  ['reclamos', 'Reclamos'],
]

function Pantalla({ ruta, api }) {
  if (ruta.pantalla === 'nuevo') return <NuevoPedido api={api} />
  if (ruta.pantalla === 'menu') return <MenuNegocio api={api} />
  if (ruta.pantalla === 'ventas') return <Ventas api={api} />
  if (ruta.pantalla === 'reclamos') return <Reclamos api={api} />
  if (ruta.pantalla === 'detalle') return <DetallePedido key={ruta.pedidoId} api={api} pedidoId={ruta.pedidoId} />
  return <PedidosDelDia api={api} />
}

/** Pantallas del restaurante (#/restaurante/...), con su sesión: { id, token }. Usar con key={sesion.id}. */
export default function AppRestaurante({ ruta: { pantalla, ...resto }, sesion, releer, cerrar }) {
  const [api] = useState(() => crearApiRestaurante(sesion.id, { alPerderAcceso: releer }))
  const perfil = useConsulta(useCallback(() => api.obtenerPerfil(), [api]))
  const nombreNegocio = perfil.datos?.nombre ?? 'Mi cuenta'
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
      <Encabezado titulo={TITULOS[pantalla]}>
        <MenuCuenta
          nombre={nombreNegocio}
          resumen={[perfil.datos?.giro, perfil.datos?.contacto].filter(Boolean).join(' · ')}
          rutaPerfil="#/restaurante/perfil"
          alSalir={alSalir}
        />
      </Encabezado>
      <main>
        {/* La pantalla sigue abierta debajo: no se pierde un pedido a medio registrar ni su protección contra duplicados. */}
        {sesion.token === null && (
          <RenovarAcceso rol="restaurante" id={sesion.id} aviso="Tu sesión venció. Escribe tu contraseña para continuar." alEntrar={alVolverAEntrar} />
        )}
        {pantalla === 'perfil' ? (
          <PerfilNegocio consulta={perfil} obtenerFoto={api.obtenerFoto} />
        ) : (
          <Pantalla ruta={{ pantalla, ...resto }} api={api} />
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
