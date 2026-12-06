import { useState } from 'react'
import './App.css'
import Cierre from './pantallas/Cierre.jsx'
import Configuracion from './pantallas/Configuracion.jsx'
import Detalle from './pantallas/Detalle.jsx'
import Disponibles from './pantallas/Disponibles.jsx'
import Pedidos from './pantallas/Pedidos.jsx'
import AppAdmin from './pantallas/admin/AppAdmin.jsx'
import AppRestaurante from './pantallas/restaurante/AppRestaurante.jsx'
import { leerRepartidorId } from './repartidor/identidad.js'
import { irA, leerRutaAdmin, leerRutaRestaurante, resolverRuta, useHash } from './rutas.js'
import { useRepartidor } from './useRepartidor.js'

const TITULOS = {
  pedidos: 'Mis pedidos',
  detalle: 'Pedido',
  disponibles: 'Disponibles',
  cierre: 'Cierre del día',
  configuracion: 'Configuración',
}
const PESTANAS = [
  ['pedidos', 'Pedidos'],
  ['disponibles', 'Disponibles'],
  ['cierre', 'Cierre'],
]

function Encabezado({ pantalla, children }) {
  return (
    <header className="encabezado">
      <h1>{TITULOS[pantalla]}</h1>
      {children}
    </header>
  )
}

function Pantalla({ ruta, vista, estado, acciones }) {
  if (ruta.pantalla === 'disponibles') return <Disponibles estado={estado} acciones={acciones} />
  if (vista === null) return <p className="nota">Cargando…</p>
  if (ruta.pantalla === 'cierre') return <Cierre vista={vista} estado={estado} acciones={acciones} />
  if (ruta.pantalla === 'detalle') {
    return <Detalle key={ruta.pedidoId} pedidoId={ruta.pedidoId} vista={vista} acciones={acciones} />
  }
  return <Pedidos vista={vista} estado={estado} acciones={acciones} />
}

function AppRepartidor({ repartidorId, ruta, alGuardar }) {
  const { vista, estado, errorLocal, acciones } = useRepartidor(repartidorId)
  const pestanaActiva = ruta.pantalla === 'detalle' ? 'pedidos' : ruta.pantalla

  return (
    <div className="app">
      <Encabezado pantalla={ruta.pantalla}>
        <a href="#/configuracion">Repartidor {repartidorId}</a>
      </Encabezado>
      {estado.sinConexion && (
        <p className="aviso-conexion" role="status">Sin conexión. Tus cambios se guardan y se envían al recuperar señal.</p>
      )}
      <main>
        {errorLocal && <p className="aviso aviso-error" role="alert">{errorLocal}</p>}
        {estado.error && !estado.sinConexion && <p className="aviso aviso-error" role="alert">{estado.error}</p>}
        {ruta.pantalla === 'configuracion' ? (
          <Configuracion repartidorId={repartidorId} alGuardar={alGuardar} />
        ) : (
          <Pantalla ruta={ruta} vista={vista} estado={estado} acciones={acciones} />
        )}
      </main>
      <nav className="pestanas" aria-label="Principal">
        {PESTANAS.map(([pantalla, texto]) => (
          <a key={pantalla} href={`#/${pantalla}`} aria-current={pantalla === pestanaActiva ? 'page' : undefined}>
            {texto}
          </a>
        ))}
      </nav>
    </div>
  )
}

function InicioRepartidor({ hash }) {
  const [repartidorId, setRepartidorId] = useState(() => leerRepartidorId())
  const ruta = resolverRuta(hash, repartidorId)

  function alGuardar(id) {
    setRepartidorId(id)
    irA('#/pedidos')
  }

  if (repartidorId === null) {
    return (
      <div className="app">
        <Encabezado pantalla="configuracion" />
        <main>
          <Configuracion repartidorId={null} alGuardar={alGuardar} />
        </main>
      </div>
    )
  }
  return <AppRepartidor key={repartidorId} repartidorId={repartidorId} ruta={ruta} alGuardar={alGuardar} />
}

export default function App() {
  const hash = useHash()
  const rutaAdmin = leerRutaAdmin(hash)
  if (rutaAdmin) return <AppAdmin ruta={rutaAdmin} />
  const rutaRestaurante = leerRutaRestaurante(hash)
  return rutaRestaurante ? <AppRestaurante ruta={rutaRestaurante} /> : <InicioRepartidor hash={hash} />
}
