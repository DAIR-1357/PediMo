import { useState } from 'react'
import { crearApiAdmin } from '../../admin/api.js'
import { leerToken } from '../../admin/sesion.js'
import Encabezado from '../../componentes/Encabezado.jsx'
import Cortes from './Cortes.jsx'
import DetalleRepartidor from './DetalleRepartidor.jsx'
import DetalleRestaurante from './DetalleRestaurante.jsx'
import PedidosAdmin from './PedidosAdmin.jsx'
import ReclamosAdmin from './ReclamosAdmin.jsx'
import Repartidores from './Repartidores.jsx'
import Reportes from './Reportes.jsx'
import Restaurantes from './Restaurantes.jsx'
import Solicitudes from './Solicitudes.jsx'
import Tarifas from './Tarifas.jsx'

const PESTANAS = [
  ['pedidos', 'Pedidos'],
  ['solicitudes', 'Solicitudes'],
  ['restaurantes', 'Negocios'],
  ['repartidores', 'Repartidores'],
  ['tarifas', 'Tarifas'],
  ['cortes', 'Cortes'],
  ['reclamos', 'Reclamos'],
  ['reportes', 'Reportes'],
]
const TITULOS = { ...Object.fromEntries(PESTANAS), pedidos: 'Pedidos del día' }

function Pantalla({ ruta: { pantalla, id }, token, alPerderAcceso }) {
  const [api] = useState(() => crearApiAdmin(token, { alPerderAcceso }))
  if (pantalla === 'restaurantes') return id ? <DetalleRestaurante key={id} api={api} id={id} /> : <Restaurantes api={api} />
  if (pantalla === 'repartidores') return id ? <DetalleRepartidor key={id} api={api} id={id} /> : <Repartidores api={api} />
  if (pantalla === 'solicitudes') return <Solicitudes api={api} />
  if (pantalla === 'tarifas') return <Tarifas api={api} />
  if (pantalla === 'cortes') return <Cortes api={api} />
  if (pantalla === 'reclamos') return <ReclamosAdmin api={api} />
  if (pantalla === 'reportes') return <Reportes api={api} />
  return <PedidosAdmin api={api} />
}

/** Panel del administrador (#/admin/...). cerrar(mensaje) vuelve al acceso y lo muestra ahí. */
export default function AppAdmin({ ruta, token, cerrar }) {
  /** Un 401 atrasado de una sesión anterior no debe cerrar la actual. */
  function perderAcceso() {
    if (leerToken() === token) cerrar('Tu sesión venció. Vuelve a entrar.')
  }

  return (
    <div className="app app-admin">
      <Encabezado titulo={TITULOS[ruta.pantalla]}>
        <button type="button" className="boton-salir" onClick={() => cerrar()}>Salir</button>
      </Encabezado>
      <main>
        <Pantalla key={token} ruta={ruta} token={token} alPerderAcceso={perderAcceso} />
      </main>
      <nav className="pestanas pestanas-admin" aria-label="Principal">
        {PESTANAS.map(([nombre, texto]) => (
          <a key={nombre} href={`#/admin/${nombre}`} aria-current={nombre === ruta.pantalla ? 'page' : undefined}>{texto}</a>
        ))}
      </nav>
    </div>
  )
}
