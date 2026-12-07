import { useEffect, useState } from 'react'
import './App.css'
import { AccesoUnico, RenovarAcceso } from './pantallas/Acceso.jsx'
import Activar from './pantallas/Activar.jsx'
import Cierre from './pantallas/Cierre.jsx'
import Cuenta from './pantallas/Cuenta.jsx'
import Detalle from './pantallas/Detalle.jsx'
import Disponibles from './pantallas/Disponibles.jsx'
import Pedidos from './pantallas/Pedidos.jsx'
import Perfil, { CompletarPerfil } from './pantallas/Perfil.jsx'
import Privacidad from './pantallas/Privacidad.jsx'
import Solicitud from './pantallas/Solicitud.jsx'
import AppAdmin from './pantallas/admin/AppAdmin.jsx'
import AppRestaurante from './pantallas/restaurante/AppRestaurante.jsx'
import { useSesiones } from './pantallas/useSesiones.js'
import { useConsulta } from './restaurante/useConsulta.js'
import {
  elegirRol, INICIO_POR_ROL, irA, leerRuta, leerRutaAdmin, leerRutaPublica, leerRutaRestaurante, reemplazarRuta, rolDeRuta,
  useHash,
} from './rutas.js'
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
  // Sin señal no se conoce el perfil y la app abre normal: el servidor no da pedidos nuevos a quien no lo ha completado.
  const { datos: perfil, recargar: recargarPerfil } = useConsulta(acciones.obtenerPerfil)
  const incompleto = perfil?.pendiente === true
  const pestanaActiva = ruta.pantalla === 'detalle' ? 'pedidos' : ruta.pantalla

  function alVolverAEntrar() {
    releer()
    acciones.sincronizar()
    recargarPerfil()
  }

  async function guardarPerfil(datos) {
    await acciones.guardarPerfil(datos)
    recargarPerfil()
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
        {/* Los pedidos siguen a la vista y se pueden registrar cambios: la cola se envía al escribir la contraseña. */}
        {sinSesion && (
          <RenovarAcceso
            rol="repartidor"
            id={repartidorId}
            aviso="Tu sesión venció. Escribe tu contraseña para enviar tus cambios y recibir pedidos."
            alEntrar={alVolverAEntrar}
          />
        )}
        {errorLocal && <p className="aviso aviso-error" role="alert">{errorLocal}</p>}
        {estado.error && !estado.sinConexion && !sinSesion && <p className="aviso aviso-error" role="alert">{estado.error}</p>}
        {ruta.pantalla === 'configuracion' ? (
          <Cuenta nombre={`Repartidor ${repartidorId}`} alSalir={alSalir}>
            {perfil && !incompleto && <Perfil perfil={perfil} guardar={guardarPerfil} obtenerFoto={acciones.obtenerFoto} />}
            {!perfil && <p className="nota">Tu perfil se muestra cuando hay señal.</p>}
            <AvisoPorEnviar vista={vista} />
          </Cuenta>
        ) : incompleto ? (
          <CompletarPerfil perfil={perfil} guardar={guardarPerfil} />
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

/** Un solo acceso para todos: según el rol de quien entró se abren sus pantallas. Los permisos los aplica el servidor. */
export default function App() {
  const hash = useHash()
  const { sesiones, releer, cerrar } = useSesiones()
  const [aviso, setAviso] = useState(null)
  const rol = elegirRol(hash, Object.keys(sesiones).filter((r) => sesiones[r] !== null))
  const publica = leerRutaPublica(hash)
  const rutaAjena = publica === null && rol !== null && rolDeRuta(hash) !== rol

  useEffect(() => {
    if (rutaAjena) reemplazarRuta(INICIO_POR_ROL[rol])
  }, [rutaAjena, rol])

  function salirDe(rolQueSale, mensaje = null) {
    cerrar(rolQueSale)
    setAviso(mensaje)
  }

  /** Reemplaza la ruta para que el token del enlace no quede en el historial. */
  function alCrearContrasena() {
    setAviso('Tu contraseña quedó guardada. Ya puedes entrar.')
    reemplazarRuta('#/')
  }

  if (publica !== null) {
    return (
      <div className="app">
        <header className="encabezado"><h1>Pedimo</h1></header>
        <main>
          {publica.pantalla === 'activar' && <Activar key={publica.token} token={publica.token} alTerminar={alCrearContrasena} />}
          {publica.pantalla === 'solicitud' && <Solicitud />}
          {publica.pantalla === 'privacidad' && <Privacidad />}
        </main>
      </div>
    )
  }
  if (rol === null) {
    return (
      <div className="app">
        <header className="encabezado"><h1>Pedimo</h1></header>
        <main>
          <AccesoUnico aviso={aviso} alEntrar={releer} />
          <a className="acceso enlace-solicitud" href="#/solicitud">Quiero unirme como repartidor o negocio</a>
        </main>
      </div>
    )
  }
  if (rutaAjena) return null // el efecto lleva a su inicio
  const sesion = sesiones[rol]
  if (rol === 'administrador') {
    return <AppAdmin ruta={leerRutaAdmin(hash)} token={sesion} cerrar={(mensaje) => salirDe(rol, mensaje)} />
  }
  const comunes = { sesion, releer, cerrar: () => salirDe(rol) }
  return rol === 'restaurante' ? (
    <AppRestaurante ruta={leerRutaRestaurante(hash)} {...comunes} />
  ) : (
    <AppRepartidor key={sesion.id} ruta={leerRuta(hash)} {...comunes} />
  )
}
