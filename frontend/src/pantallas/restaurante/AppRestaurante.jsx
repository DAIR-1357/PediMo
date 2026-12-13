import { useCallback, useState } from 'react'
import { apagarAvisos } from '../../avisos.js'
import Encabezado from '../../componentes/Encabezado.jsx'
import EstadoConexion from '../../componentes/EstadoConexion.jsx'
import MenuCuenta from '../../componentes/MenuCuenta.jsx'
import Navegacion from '../../componentes/Navegacion.jsx'
import { esApp } from '../../plataforma.js'
import { crearApiRestaurante } from '../../restaurante/api.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { irA } from '../../rutas.js'
import { EVENTO_ENTRAR } from '../../sesion.js'
import { useTiempoReal } from '../../tiempoReal.js'
import { useAvisos } from '../../useAvisos.js'
import { RenovarAcceso } from '../Acceso.jsx'
import Soporte from '../Soporte.jsx'
import DetallePedido from './DetallePedido.jsx'
import MenuNegocio from './MenuNegocio.jsx'
import NuevoPedido from './NuevoPedido.jsx'
import PedidosDelDia from './PedidosDelDia.jsx'
import PerfilNegocio from './PerfilNegocio.jsx'
import Promociones from './Promociones.jsx'
import Reclamos from './Reclamos.jsx'
import Tienda from './Tienda.jsx'
import Ventas from './Ventas.jsx'

const TITULOS = {
  pedidos: 'Pedidos del día',
  detalle: 'Pedido',
  nuevo: 'Nuevo pedido',
  menu: 'Menú',
  promociones: 'Promociones',
  tienda: 'Mi tienda',
  ventas: 'Ventas y corte',
  reclamos: 'Reclamos',
  perfil: 'Mi perfil',
  soporte: 'Ayuda y soporte',
}
const SECCIONES = [
  ['pedidos', 'Pedidos'],
  ['nuevo', 'Nuevo'],
  ['menu', 'Menú'],
  ['tienda', 'Tienda'],
  ['ventas', 'Ventas'],
  ['reclamos', 'Reclamos'],
]

function Pantalla({ ruta, api }) {
  if (ruta.pantalla === 'nuevo') return <NuevoPedido api={api} />
  if (ruta.pantalla === 'menu') return <MenuNegocio api={api} />
  if (ruta.pantalla === 'promociones') return <Promociones api={api} />
  if (ruta.pantalla === 'tienda') return <Tienda api={api} />
  if (ruta.pantalla === 'ventas') return <Ventas api={api} />
  if (ruta.pantalla === 'reclamos') return <Reclamos api={api} />
  if (ruta.pantalla === 'soporte') {
    return <Soporte key={ruta.pedidoId} obtener={api.obtenerReportes} enviar={api.enviarReporte} pedidoId={ruta.pedidoId} />
  }
  if (ruta.pantalla === 'detalle') return <DetallePedido key={ruta.pedidoId} api={api} pedidoId={ruta.pedidoId} />
  return <PedidosDelDia api={api} />
}

/** Pantallas que se abren desde otra sección. */
const SECCION_DE = { detalle: 'pedidos', promociones: 'menu' }

/** Pantallas del restaurante (#/restaurante/...), con su sesión: { id, token }. Usar con key={sesion.id}. */
export default function AppRestaurante({ ruta: { pantalla, ...resto }, sesion, releer, cerrar }) {
  const [api] = useState(() => crearApiRestaurante(sesion.id, { alPerderAcceso: releer }))
  const perfil = useConsulta(useCallback(() => api.obtenerPerfil(), [api]))
  useTiempoReal(sesion.token === null ? null : '/api/restaurante/eventos', sesion.token)
  const avisosBloqueados = useAvisos(true, sesion.token, api.guardarTokenPush)
  const nombreNegocio = perfil.datos?.nombre ?? 'Mi cuenta'

  function alVolverAEntrar() {
    releer()
    window.dispatchEvent(new Event(EVENTO_ENTRAR))
  }

  function alSalir() {
    if (esApp()) apagarAvisos().catch(() => {})
    irA('#/restaurante/pedidos')
    cerrar()
  }

  return (
    <div className="app app-lateral">
      <Encabezado titulo={TITULOS[pantalla]} conexion={<EstadoConexion textoListo="Conexión recuperada" />}>
        <MenuCuenta
          nombre={nombreNegocio}
          resumen={[perfil.datos?.giro, perfil.datos?.contacto].filter(Boolean).join(' · ')}
          rutaPerfil="#/restaurante/perfil"
          rutaSoporte="#/restaurante/soporte"
          alSalir={alSalir}
        />
      </Encabezado>
      <main>
        {/* La pantalla sigue abierta debajo: no se pierde un pedido a medio registrar ni su protección contra duplicados. */}
        {sesion.token === null && (
          <RenovarAcceso rol="restaurante" id={sesion.id} aviso="Tu sesión venció. Escribe tu contraseña para continuar." alEntrar={alVolverAEntrar} />
        )}
        {avisosBloqueados && pantalla === 'pedidos' && (
          <p className="nota">No te avisaremos cuando llegue un pedido de la app: permite las notificaciones de Pedimo en los ajustes del teléfono.</p>
        )}
        {pantalla === 'perfil' ? (
          <PerfilNegocio consulta={perfil} obtenerFoto={api.obtenerFoto} />
        ) : (
          <Pantalla ruta={{ pantalla, ...resto }} api={api} />
        )}
      </main>
      <Navegacion secciones={SECCIONES} base="#/restaurante/" activa={SECCION_DE[pantalla] ?? pantalla} />
    </div>
  )
}
