import { useState } from 'react'
import { salir } from '../../acceso.js'
import { crearApiAdmin } from '../../admin/api.js'
import { borrarToken, leerToken } from '../../admin/sesion.js'
import { AccesoAdmin } from '../Acceso.jsx'
import Cortes from './Cortes.jsx'
import DetalleRepartidor from './DetalleRepartidor.jsx'
import DetalleRestaurante from './DetalleRestaurante.jsx'
import PedidosAdmin from './PedidosAdmin.jsx'
import ReclamosAdmin from './ReclamosAdmin.jsx'
import Repartidores from './Repartidores.jsx'
import Reportes from './Reportes.jsx'
import Restaurantes from './Restaurantes.jsx'
import Tarifas from './Tarifas.jsx'

const PESTANAS = [
  ['pedidos', 'Pedidos'],
  ['restaurantes', 'Restaurantes'],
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
  if (pantalla === 'tarifas') return <Tarifas api={api} />
  if (pantalla === 'cortes') return <Cortes api={api} />
  if (pantalla === 'reclamos') return <ReclamosAdmin api={api} />
  if (pantalla === 'reportes') return <Reportes api={api} />
  return <PedidosAdmin api={api} />
}

/** Panel del administrador (#/admin/...). Sin sesión, toda ruta muestra el acceso. */
export default function AppAdmin({ ruta }) {
  const [token, setToken] = useState(() => leerToken())
  const [aviso, setAviso] = useState(null)

  function cerrar(mensaje) {
    borrarToken()
    setToken(null)
    setAviso(mensaje)
  }

  function alSalir() {
    cerrar(null)
    salir(token)
  }

  /** Un 401 atrasado de una sesión anterior no debe cerrar la actual. */
  function perderAcceso() {
    if (leerToken() === token) cerrar('Tu sesión venció. Escribe la contraseña de nuevo.')
  }

  return (
    <div className="app app-admin">
      <header className="encabezado">
        <h1>{token === null ? 'Administrador' : TITULOS[ruta.pantalla]}</h1>
        {token !== null && <button type="button" className="boton-salir" onClick={alSalir}>Salir</button>}
      </header>
      <main>
        {token === null ? (
          <AccesoAdmin aviso={aviso} alEntrar={setToken} />
        ) : (
          <Pantalla ruta={ruta} token={token} alPerderAcceso={perderAcceso} />
        )}
      </main>
      {token !== null && (
        <nav className="pestanas pestanas-admin" aria-label="Principal">
          {PESTANAS.map(([nombre, texto]) => (
            <a key={nombre} href={`#/admin/${nombre}`} aria-current={nombre === ruta.pantalla ? 'page' : undefined}>{texto}</a>
          ))}
        </nav>
      )}
    </div>
  )
}
