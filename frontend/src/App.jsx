import './App.css'
import { AccesoConPin } from './pantallas/Acceso.jsx'
import Cierre from './pantallas/Cierre.jsx'
import Cuenta from './pantallas/Cuenta.jsx'
import Detalle from './pantallas/Detalle.jsx'
import Disponibles from './pantallas/Disponibles.jsx'
import Pedidos from './pantallas/Pedidos.jsx'
import AppAdmin from './pantallas/admin/AppAdmin.jsx'
import AppRestaurante from './pantallas/restaurante/AppRestaurante.jsx'
import { useSesion } from './pantallas/useSesion.js'
import { irA, leerRuta, leerRutaAdmin, leerRutaRestaurante, useHash } from './rutas.js'
import { useRepartidor } from './useRepartidor.js'

const TITULOS = {
  acceso: 'Repartidor',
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

function Pantalla({ ruta, vista, estado, acciones, sinSesion }) {
  if (ruta.pantalla === 'disponibles') return <Disponibles estado={estado} acciones={acciones} sinSesion={sinSesion} />
  if (vista === null) return <p className="nota">Cargando…</p>
  if (ruta.pantalla === 'cierre') return <Cierre vista={vista} estado={estado} acciones={acciones} />
  if (ruta.pantalla === 'detalle') {
    return <Detalle key={ruta.pedidoId} pedidoId={ruta.pedidoId} vista={vista} acciones={acciones} />
  }
  return <Pedidos vista={vista} estado={estado} acciones={acciones} />
}

function AvisoPorEnviar({ vista }) {
  const pendientes = vista?.cola.filter((c) => c.estado === 'PENDIENTE').length ?? 0
  if (pendientes === 0) return null
  return (
    <p className="aviso aviso-alerta">
      Tienes {pendientes === 1 ? '1 cambio por enviar' : `${pendientes} cambios por enviar`}. Si cierras la sesión, se quedan en
      este teléfono hasta que vuelvas a entrar.
    </p>
  )
}

function AppRepartidor({ sesion, ruta, releer, cerrar }) {
  const repartidorId = sesion.id
  const sinSesion = sesion.token === null
  const { vista, estado, errorLocal, acciones } = useRepartidor(repartidorId, releer)
  const pestanaActiva = ruta.pantalla === 'detalle' ? 'pedidos' : ruta.pantalla

  function alVolverAEntrar() {
    releer()
    acciones.sincronizar()
  }

  function alSalir() {
    irA('#/pedidos')
    cerrar()
    // Después de cerrar: desde ahí ninguna descarga en camino vuelve a guardar pedidos.
    acciones.limpiarAlSalir().catch(() => {}) // si falla, los datos siguen ocultos y se intenta en la próxima salida
  }

  return (
    <div className="app">
      <Encabezado pantalla={ruta.pantalla}>
        <a href="#/configuracion">Repartidor {repartidorId}</a>
      </Encabezado>
      {estado.sinConexion && (
        <p className="aviso-conexion" role="status">Sin conexión. Tus cambios se guardan y se envían al recuperar señal.</p>
      )}
      <main>
        {/* Los pedidos siguen a la vista y se pueden registrar cambios: la cola se envía al escribir el PIN. */}
        {sinSesion && (
          <AccesoConPin
            rol="repartidor"
            id={repartidorId}
            aviso="Tu sesión venció. Escribe tu PIN para enviar tus cambios y recibir pedidos."
            alEntrar={alVolverAEntrar}
          />
        )}
        {errorLocal && <p className="aviso aviso-error" role="alert">{errorLocal}</p>}
        {estado.error && !estado.sinConexion && !sinSesion && <p className="aviso aviso-error" role="alert">{estado.error}</p>}
        {ruta.pantalla === 'configuracion' ? (
          <Cuenta nombre={`Repartidor ${repartidorId}`} alSalir={alSalir}>
            <AvisoPorEnviar vista={vista} />
          </Cuenta>
        ) : (
          <Pantalla ruta={ruta} vista={vista} estado={estado} acciones={acciones} sinSesion={sinSesion} />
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
  const { sesion, releer, cerrar } = useSesion('repartidor')

  if (sesion === null) {
    return (
      <div className="app">
        <Encabezado pantalla="acceso" />
        <main>
          <AccesoConPin rol="repartidor" alEntrar={releer} />
        </main>
      </div>
    )
  }
  return <AppRepartidor key={sesion.id} sesion={sesion} ruta={leerRuta(hash)} releer={releer} cerrar={cerrar} />
}

export default function App() {
  const hash = useHash()
  const rutaAdmin = leerRutaAdmin(hash)
  if (rutaAdmin) return <AppAdmin ruta={rutaAdmin} />
  const rutaRestaurante = leerRutaRestaurante(hash)
  return rutaRestaurante ? <AppRestaurante ruta={rutaRestaurante} /> : <InicioRepartidor hash={hash} />
}
