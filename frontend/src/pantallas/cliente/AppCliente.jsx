import { useEffect, useRef, useState } from 'react'
import { apagarAvisos } from '../../avisos.js'
import { crearApiCliente } from '../../cliente/api.js'
import { CARRITO_VACIO, contarProductos, guardarCarrito, leerCarrito } from '../../cliente/carrito.js'
import { useFavoritos } from '../../cliente/useFavoritos.js'
import Encabezado from '../../componentes/Encabezado.jsx'
import EstadoConexion from '../../componentes/EstadoConexion.jsx'
import Navegacion from '../../componentes/Navegacion.jsx'
import { esApp } from '../../plataforma.js'
import { INICIO_CLIENTE, irA, leerRutaCliente, reemplazarRuta } from '../../rutas.js'
import { EVENTO_ENTRAR } from '../../sesion.js'
import { AccesoCliente, RenovarAcceso } from '../Acceso.jsx'
import Registro from '../Registro.jsx'
import Soporte from '../Soporte.jsx'
import Carrito from './Carrito.jsx'
import Confirmar from './Confirmar.jsx'
import Direcciones from './Direcciones.jsx'
import Inicio from './Inicio.jsx'
import MisPedidos from './MisPedidos.jsx'
import Negocio from './Negocio.jsx'
import PagoSimulado from './PagoSimulado.jsx'
import PedidoDetalle from './PedidoDetalle.jsx'
import PerfilCliente from './PerfilCliente.jsx'

const TITULOS = {
  inicio: 'Pedimo',
  negocio: 'Menú',
  carrito: 'Mi carrito',
  entrar: 'Entrar',
  registro: 'Mi cuenta',
  confirmar: 'Confirmar pedido',
  pedidos: 'Mis pedidos',
  pedido: 'Mi pedido',
  direcciones: 'Mis direcciones',
  perfil: 'Mi perfil',
  soporte: 'Ayuda',
  'pago-simulado': 'Pago de prueba',
}
const CON_SESION = ['confirmar', 'pedidos', 'pedido', 'direcciones', 'perfil', 'soporte']
const DE_ACCESO = ['entrar', 'registro']
/** Sección de la navegación a la que pertenece cada pantalla interna. */
const SECCION_DE = {
  negocio: 'inicio', confirmar: 'carrito', pedido: 'pedidos', 'pago-simulado': 'pedidos', direcciones: 'perfil', soporte: 'perfil', entrar: 'perfil', registro: 'perfil',
}

/** Pantallas con cuenta. Con token null se siguen viendo: solo falta volver a entrar. */
function ConCuenta({ ruta, sesion, releer, cerrar, carrito, setCarrito, alRearmar }) {
  const [api] = useState(() => crearApiCliente(sesion.id, { alPerderAcceso: releer }))

  function alVolverAEntrar() {
    releer()
    window.dispatchEvent(new Event(EVENTO_ENTRAR))
  }

  function salir(ruta = INICIO_CLIENTE) {
    setCarrito(CARRITO_VACIO) // el teléfono puede ser de alguien más
    irA(ruta)
    cerrar()
    if (esApp()) apagarAvisos().catch(() => {})
  }

  return (
    <>
      {sesion.token === null && (
        <RenovarAcceso rol="cliente" id={sesion.id} aviso="Tu sesión venció. Vuelve a entrar para continuar." alEntrar={alVolverAEntrar} />
      )}
      {ruta.pantalla === 'confirmar' && <Confirmar api={api} carrito={carrito} vaciar={() => setCarrito(CARRITO_VACIO)} />}
      {ruta.pantalla === 'pedidos' && <MisPedidos api={api} carrito={carrito} alRearmar={alRearmar} />}
      {ruta.pantalla === 'pedido' && (
        <PedidoDetalle key={ruta.id} api={api} pedidoId={ruta.id} token={sesion.token} carrito={carrito} alRearmar={alRearmar} />
      )}
      {ruta.pantalla === 'direcciones' && <Direcciones api={api} />}
      {ruta.pantalla === 'soporte' && (
        <Soporte key={ruta.id} obtener={api.obtenerReportes} enviar={api.enviarReporte} pedidoId={ruta.id} deCliente />
      )}
      {ruta.pantalla === 'perfil' && <PerfilCliente api={api} salir={() => salir()} alEliminar={() => salir('#/cuenta-eliminada')} />}
    </>
  )
}

/**
 * Pantallas del cliente ('#/c/…'). El catálogo y el carrito sirven sin cuenta; se pide al confirmar.
 * @param sesion { id, token } o null. Usar con key={sesion?.id}.
 */
export default function AppCliente({ ruta, sesion, releer, cerrar }) {
  const { pantalla, id } = ruta
  const [carrito, setCarritoLocal] = useState(() => leerCarrito())
  const [avisoCarrito, setAvisoCarrito] = useState(null)
  const favoritos = useFavoritos(sesion, releer)
  const volver = useRef(INICIO_CLIENTE)
  const pideCuenta = CON_SESION.includes(pantalla)
  const conAcceso = Boolean(sesion?.token)
  const productos = contarProductos(carrito)
  const secciones = [
    ['inicio', 'Inicio'],
    ['carrito', productos > 0 ? `Carrito (${productos})` : 'Carrito'],
    ['pedidos', 'Pedidos'],
    ['perfil', sesion ? 'Perfil' : 'Entrar'],
  ]

  function setCarrito(nuevo) {
    guardarCarrito(nuevo)
    setCarritoLocal(nuevo)
    if (nuevo.negocio?.id !== carrito.negocio?.id) setAvisoCarrito(null)
  }

  function alRearmar(nuevo, aviso) {
    setCarrito(nuevo)
    setAvisoCarrito(aviso)
    irA('#/c/carrito')
  }

  // Al terminar de entrar se regresa a lo que se quería abrir, por ejemplo a confirmar el pedido.
  useEffect(() => {
    if (pideCuenta) volver.current = window.location.hash
  }, [pideCuenta, pantalla, id])

  // Se lee la ruta del momento: al entrar ya pudo cambiar, aunque la pantalla todavía no se entere.
  useEffect(() => {
    const actual = leerRutaCliente(window.location.hash)?.pantalla
    if (conAcceso && DE_ACCESO.includes(actual)) reemplazarRuta(INICIO_CLIENTE)
  }, [conAcceso, pantalla])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pantalla, id])

  function alEntrar() {
    if (!pideCuenta) reemplazarRuta(volver.current)
    releer()
  }

  return (
    <div className="app app-lateral">
      <Encabezado titulo={TITULOS[pantalla]} conexion={<EstadoConexion textoListo="Conexión recuperada" />} />
      <main>
        {pantalla === 'inicio' && <Inicio favoritos={favoritos?.ids} />}
        {pantalla === 'negocio' && <Negocio key={id} negocioId={id} favoritos={favoritos} carrito={carrito} setCarrito={setCarrito} />}
        {pantalla === 'carrito' && <Carrito carrito={carrito} setCarrito={setCarrito} aviso={avisoCarrito} />}
        {pantalla === 'pago-simulado' && <PagoSimulado idPreferencia={id} />}
        {pantalla === 'registro' && <Registro tipo="cliente" alTerminar={alEntrar} />}
        {(pantalla === 'entrar' || (pideCuenta && sesion === null)) && (
          <>
            <AccesoCliente aviso={pantalla === 'confirmar' ? 'Entra o crea tu cuenta para terminar tu pedido.' : null} alEntrar={alEntrar} />
            <div className="acceso contenido">
              <a className="boton boton-secundario" href="#/c/registro">Crear mi cuenta</a>
            </div>
          </>
        )}
        {pideCuenta && sesion !== null && (
          <ConCuenta ruta={ruta} sesion={sesion} releer={releer} cerrar={cerrar} carrito={carrito} setCarrito={setCarrito} alRearmar={alRearmar} />
        )}
      </main>
      <Navegacion secciones={secciones} base="#/c/" activa={SECCION_DE[pantalla] ?? pantalla} />
    </div>
  )
}
