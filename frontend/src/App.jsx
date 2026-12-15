import { useEffect, useState } from 'react'
import './App.css'
import Aviso from './componentes/Aviso.jsx'
import ContactoSoporte from './componentes/ContactoSoporte.jsx'
import BotonEmergencia from './componentes/BotonEmergencia.jsx'
import Disponibilidad from './componentes/Disponibilidad.jsx'
import Encabezado from './componentes/Encabezado.jsx'
import EstadoConexion from './componentes/EstadoConexion.jsx'
import { LogoHorizontal } from './componentes/Marca.jsx'
import MenuCuenta from './componentes/MenuCuenta.jsx'
import Navegacion from './componentes/Navegacion.jsx'
import Vacio from './componentes/Vacio.jsx'
import { AccesoUnico, RenovarAcceso } from './pantallas/Acceso.jsx'
import AppSolicitante from './pantallas/AppSolicitante.jsx'
import Cierre from './pantallas/Cierre.jsx'
import Demanda from './pantallas/Demanda.jsx'
import Seguro from './pantallas/Seguro.jsx'
import CuentaBancaria from './pantallas/CuentaBancaria.jsx'
import Documentos from './pantallas/Documentos.jsx'
import PaginaEliminarCuenta, { CuentaEliminada, SolicitarEliminacion } from './pantallas/EliminarCuenta.jsx'
import Invitar from './pantallas/Invitar.jsx'
import Detalle from './pantallas/Detalle.jsx'
import Disponibles from './pantallas/Disponibles.jsx'
import PedidoCliente from './pantallas/PedidoCliente.jsx'
import Pedidos from './pantallas/Pedidos.jsx'
import Perfil, { CompletarPerfil } from './pantallas/Perfil.jsx'
import Privacidad from './pantallas/Privacidad.jsx'
import Registro from './pantallas/Registro.jsx'
import Soporte from './pantallas/Soporte.jsx'
import AppAdmin from './pantallas/admin/AppAdmin.jsx'
import AppCliente from './pantallas/cliente/AppCliente.jsx'
import AppRestaurante from './pantallas/restaurante/AppRestaurante.jsx'
import { apagarAvisos } from './avisos.js'
import { consultarPlataforma, ENLACE_APP, esApp } from './plataforma.js'
import { useSesiones } from './pantallas/useSesiones.js'
import { useConsulta } from './restaurante/useConsulta.js'
import {
  elegirRol, esRutaVacia, INICIO_CLIENTE, INICIO_POR_ROL, irA, leerRuta, leerRutaAdmin, leerRutaCliente, leerRutaPublica,
  leerRutaRestaurante, reemplazarRuta, rolDeRuta, RUTA_ENTRAR, useHash,
} from './rutas.js'
import { textoVehiculo } from './solicitud.js'
import { EVENTO_CHAT, EVENTO_PEDIDOS, useTiempoReal } from './tiempoReal.js'
import { useAvisos } from './useAvisos.js'
import { useCompartirUbicacion } from './useCompartirUbicacion.js'
import { useRepartidor } from './useRepartidor.js'

const TITULOS = {
  pedidos: 'Mis pedidos',
  detalle: 'Pedido',
  disponibles: 'Disponibles',
  cierre: 'Tu dinero',
  perfil: 'Mi perfil',
  soporte: 'Ayuda y soporte',
}
const SECCIONES = [
  ['pedidos', 'Pedidos'],
  ['disponibles', 'Disponibles'],
  ['cierre', 'Cierre'],
  ['perfil', 'Cuenta'],
]

/** La web del repartidor cuando los pedidos nuevos son solo de la app. */
function SoloEnApp() {
  return (
    <Vacio icono="disponibles">
      Los pedidos nuevos se ven y se toman desde la app de Pedimo. Aquí puedes terminar los que ya tomaste.{' '}
      {ENLACE_APP && <a href={ENLACE_APP} target="_blank" rel="noreferrer">Descargar la app</a>}
    </Vacio>
  )
}

function Pantalla({ ruta, vista, estado, acciones, sinSesion, disponible, soloApp, vehiculo }) {
  if (ruta.pantalla === 'disponibles') {
    if (soloApp) return <SoloEnApp />
    return (
      <>
        <Disponibles estado={estado} acciones={acciones} sinSesion={sinSesion} disponible={disponible} />
        <Demanda obtener={acciones.obtenerDemanda} sinConexion={estado.sinConexion || sinSesion} />
      </>
    )
  }
  if (vista === null) return <p className="nota">Cargando…</p>
  if (ruta.pantalla === 'cierre') return <Cierre vista={vista} estado={estado} acciones={acciones} />
  if (ruta.pantalla === 'detalle') {
    return <Detalle key={ruta.pedidoId} pedidoId={ruta.pedidoId} vista={vista} acciones={acciones} vehiculo={vehiculo} />
  }
  return <Pedidos vista={vista} estado={estado} acciones={acciones} />
}

function AvisoPorEnviar({ pendientes }) {
  if (pendientes === 0) return null
  return (
    <Aviso>
      Tienes {pendientes === 1 ? '1 cambio por enviar' : `${pendientes} cambios por enviar`}. Si cierras la sesión, se quedan en
      este teléfono hasta que vuelvas a entrar.
    </Aviso>
  )
}

function AppRepartidor({ sesion, ruta, releer, cerrar }) {
  const repartidorId = sesion.id
  const sinSesion = sesion.token === null
  const { vista, estado, errorLocal, acciones } = useRepartidor(repartidorId, releer)
  useTiempoReal(sinSesion ? null : '/api/repartidor/eventos', sesion.token)
  // Sin señal no se conoce el perfil y la app abre normal: el servidor no da pedidos nuevos a quien no lo ha completado.
  const { datos: perfil, recargar: recargarPerfil } = useConsulta(acciones.obtenerPerfil)
  const disponibilidad = useConsulta(acciones.obtenerDisponibilidad)
  // Mientras no se sabe se muestra todo: el límite lo aplica el servidor.
  const soloApp = useConsulta(consultarPlataforma).datos?.soloApp === true
  const disponible = disponibilidad.datos && disponibilidad.datos.disponibleHasta !== null
  const avisosBloqueados = useAvisos(Boolean(disponible), sesion.token, acciones.guardarTokenPush, disponibilidad.datos)
  const nombre = perfil?.nombre ?? 'Mi cuenta'
  const resumen = perfil && [perfil.tipoVehiculo && textoVehiculo(perfil.tipoVehiculo), perfil.telefono].filter(Boolean).join(' · ')
  const incompleto = perfil?.pendiente === true
  const pendientes = vista?.cola.filter((c) => c.estado === 'PENDIENTE').length ?? 0
  const porResolver = vista?.cola.some((c) => c.estado === 'ERROR') || vista?.rechazos.length > 0
  const conPedido = vista?.pedidos.some((p) => ['ASIGNADO', 'RECOGIDO'].includes(p.estado)) === true
  const porConfirmar = vista?.pedidos.find((p) => p.estado === 'ASIGNADO' && p.confirmarAntesDe)
  const ubicacion = useCompartirUbicacion(conPedido && !sinSesion, acciones.enviarUbicacion)

  useEffect(() => {
    const alCambiar = () => acciones.sincronizar()
    window.addEventListener(EVENTO_PEDIDOS, alCambiar)
    window.addEventListener(EVENTO_CHAT, alCambiar) // la lista dice cuántos mensajes faltan por leer
    return () => {
      window.removeEventListener(EVENTO_PEDIDOS, alCambiar)
      window.removeEventListener(EVENTO_CHAT, alCambiar)
    }
  }, [acciones])

  function alVolverAEntrar() {
    releer()
    acciones.sincronizar()
    recargarPerfil()
    disponibilidad.recargar()
  }

  async function guardarPerfil(datos) {
    await acciones.guardarPerfil(datos)
    recargarPerfil()
  }

  function alSalir() {
    irA('#/pedidos')
    cerrar()
    if (esApp()) apagarAvisos().catch(() => {})
    // Después de cerrar: desde ahí ninguna descarga en camino vuelve a guardar pedidos.
    acciones.limpiarAlSalir().catch(() => {}) // si falla, los datos siguen ocultos y se intenta en la próxima salida
  }

  return (
    <div className="app">
      <Encabezado
        titulo={TITULOS[ruta.pantalla]}
        conexion={
          <EstadoConexion
            sinConexion={estado.sinConexion}
            sincronizando={estado.sincronizando}
            pendientes={pendientes}
            alCorriente={!estado.error && !sinSesion && !porResolver}
            textoListo="Todo al corriente"
          />
        }
      >
        <MenuCuenta nombre={nombre} resumen={resumen} rutaPerfil="#/perfil" rutaSoporte="#/soporte" alSalir={alSalir}>
          <AvisoPorEnviar pendientes={pendientes} />
        </MenuCuenta>
      </Encabezado>
      <main>
        {/* Los pedidos siguen a la vista y se pueden registrar cambios: la cola se envía al volver a entrar. */}
        {sinSesion && (
          <RenovarAcceso
            rol="repartidor"
            id={repartidorId}
            aviso="Tu sesión venció. Vuelve a entrar para enviar tus cambios y recibir pedidos."
            alEntrar={alVolverAEntrar}
          />
        )}
        {errorLocal && <Aviso tipo="error" role="alert">{errorLocal}</Aviso>}
        {conPedido && !sinSesion && (ubicacion.negado ? (
          <Aviso>Permite la ubicación de Pedimo en los ajustes para que el negocio y el cliente vean que vas en camino. El pedido funciona igual.</Aviso>
        ) : (
          <p className="nota">Compartes tu ubicación con el negocio mientras vas por el pedido y con el cliente mientras se lo llevas.</p>
        ))}
        {estado.error && !estado.sinConexion && !sinSesion && <Aviso tipo="error" role="alert">{estado.error}</Aviso>}
        {/* En Pedidos ya lo dice su tarjeta. */}
        {porConfirmar && !['pedidos', 'detalle'].includes(ruta.pantalla) && (
          <Aviso role="alert">Te asignamos el pedido {porConfirmar.id}. <a href={`#/pedidos/${porConfirmar.id}`}>Ábrelo y confirma que vas</a></Aviso>
        )}
        {/* Antes que el perfil incompleto: quien no puede completarlo también necesita ayuda. */}
        {ruta.pantalla === 'soporte' ? (
          <Soporte key={ruta.pedidoId} obtener={acciones.obtenerReportes} enviar={acciones.enviarReporte} pedidoId={ruta.pedidoId} />
        ) : incompleto ? (
          <CompletarPerfil perfil={perfil} guardar={guardarPerfil} />
        ) : ruta.pantalla === 'perfil' ? (
          perfil ? (
            <>
              <Perfil perfil={perfil} resumen={resumen} guardar={guardarPerfil} obtenerFoto={acciones.obtenerFoto} />
              {perfil.tipoVehiculo === 'MOTOCICLETA' && <Documentos perfil={perfil} obtener={acciones.obtenerRevisiones} enviar={acciones.enviarRevision} />}
              <Seguro obtener={acciones.obtenerSeguro} />
              <CuentaBancaria obtener={acciones.obtenerClabe} guardar={acciones.guardarClabe} />
              <Invitar obtener={acciones.obtenerInvitacion} />
              <SolicitarEliminacion
                obtener={acciones.obtenerEliminacion} pedir={acciones.pedirEliminacion} retirar={acciones.retirarEliminacion}
                borra="Borramos tu nombre, teléfono, INE, documentos, fotos, vehículo y CLABE."
              />
            </>
          ) : (
            <p className="nota">Tu perfil se muestra cuando hay señal.</p>
          )
        ) : (
          <>
            {!soloApp && ['pedidos', 'disponibles'].includes(ruta.pantalla) && (
              <Disponibilidad
                consulta={disponibilidad}
                cambiar={acciones.cambiarDisponibilidad}
                cambiarAutomatico={acciones.cambiarAutomatico}
                enviarSelfie={acciones.enviarRevision}
                bloqueado={estado.sinConexion || sinSesion}
              />
            )}
            {avisosBloqueados && disponible && ruta.pantalla === 'disponibles' && (
              <Aviso>No te avisaremos de pedidos nuevos: permite las notificaciones de Pedimo en los ajustes del teléfono.</Aviso>
            )}
            <Pantalla ruta={ruta} vista={vista} estado={estado} acciones={acciones} sinSesion={sinSesion} disponible={disponible} soloApp={soloApp} vehiculo={perfil?.tipoVehiculo} />
          </>
        )}
        {conPedido && <BotonEmergencia avisar={acciones.avisarEmergencia} />}
      </main>
      <Navegacion secciones={soloApp ? SECCIONES.filter(([s]) => s !== 'disponibles') : SECCIONES} base="#/" activa={ruta.pantalla === 'detalle' ? 'pedidos' : ruta.pantalla} />
    </div>
  )
}

/**
 * Sin sesión se abre el catálogo. Repartidores, negocios y administrador entran por '#/entrar', y según el rol se abren
 * sus pantallas. El cliente tiene las suyas en '#/c/…', aunque el equipo tenga otra sesión. Los permisos los aplica el servidor.
 */
export default function App() {
  const hash = useHash()
  const { sesiones, releer, cerrar } = useSesiones()
  const [aviso, setAviso] = useState(null)
  const rol = elegirRol(hash, Object.keys(sesiones).filter((r) => r !== 'cliente' && sesiones[r] !== null))
  const publica = leerRutaPublica(hash)
  const deCliente = leerRutaCliente(hash) ?? (rol === null && esRutaVacia(hash) ? leerRutaCliente(INICIO_CLIENTE) : null)
  const rutaAjena =
    publica === null && deCliente === null && rol !== null && (rolDeRuta(hash) !== rol || hash === RUTA_ENTRAR)

  useEffect(() => {
    if (rutaAjena) reemplazarRuta(INICIO_POR_ROL[rol])
  }, [rutaAjena, rol])

  function salirDe(rolQueSale, mensaje = null) {
    cerrar(rolQueSale)
    setAviso(mensaje)
    if (esRutaVacia(hash)) reemplazarRuta(RUTA_ENTRAR) // si no, se abriría el catálogo
  }

  /** Ya quedó dentro, con el rol de su cuenta. Reemplaza la ruta para que el token del enlace no quede en el historial. */
  function alCrearCuenta(rolNuevo) {
    setAviso(null)
    releer()
    reemplazarRuta(INICIO_POR_ROL[rolNuevo])
  }

  if (publica !== null) {
    return (
      <div className="app">
        <header className="encabezado"><h1>Pedimo</h1></header>
        <main>
          {publica.pantalla === 'activar' && <Registro key={publica.token} tipo="activar" enlace={publica.token} alTerminar={alCrearCuenta} />}
          {publica.pantalla === 'pedido' && <PedidoCliente key={publica.token} token={publica.token} />}
          {publica.pantalla === 'registro' && <Registro tipo="unirse" alTerminar={alCrearCuenta} />}
          {publica.pantalla === 'privacidad' && <Privacidad />}
          {publica.pantalla === 'eliminar-cuenta' && <PaginaEliminarCuenta />}
          {publica.pantalla === 'cuenta-eliminada' && <CuentaEliminada />}
          {['activar', 'registro'].includes(publica.pantalla) && <ContactoSoporte className="tarjeta acceso" />}
        </main>
      </div>
    )
  }
  if (deCliente !== null) {
    return <AppCliente key={sesiones.cliente?.id} ruta={deCliente} sesion={sesiones.cliente} releer={releer} cerrar={() => cerrar('cliente')} />
  }
  if (rol === null) {
    return (
      <div className="app app-entrada">
        <main>
          <div className="entrada">
            <header>
              <h1 className="solo-lector">Pedimo</h1>
              <LogoHorizontal />
            </header>
            <AccesoUnico aviso={aviso} alEntrar={releer} />
            <div className="entrada-unirse">
              <a className="boton boton-secundario" href="#/registro">Quiero unirme como repartidor o negocio</a>
              <a className="volver" href={INICIO_CLIENTE}>Quiero hacer un pedido</a>
            </div>
            <ContactoSoporte />
          </div>
        </main>
      </div>
    )
  }
  if (rutaAjena) return null // el efecto lleva a su inicio
  const sesion = sesiones[rol]
  if (rol === 'administrador') {
    return <AppAdmin ruta={leerRutaAdmin(hash)} token={sesion} cerrar={(mensaje) => salirDe(rol, mensaje)} />
  }
  if (rol === 'solicitante') {
    return <AppSolicitante key={sesion.token} sesion={sesion} cerrar={(mensaje) => salirDe(rol, mensaje)} />
  }
  const comunes = { sesion, releer, cerrar: () => salirDe(rol) }
  return rol === 'restaurante' ? (
    <AppRestaurante key={`${sesion.id}-${sesion.empleadoId ?? 'dueno'}`} ruta={leerRutaRestaurante(hash)} {...comunes} />
  ) : (
    <AppRepartidor key={sesion.id} ruta={leerRuta(hash)} {...comunes} />
  )
}
