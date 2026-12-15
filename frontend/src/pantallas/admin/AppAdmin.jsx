import { useState } from 'react'
import { crearApiAdmin } from '../../admin/api.js'
import { leerToken } from '../../admin/sesion.js'
import Encabezado from '../../componentes/Encabezado.jsx'
import Navegacion from '../../componentes/Navegacion.jsx'
import { useTiempoReal } from '../../tiempoReal.js'
import Clientes from './Clientes.jsx'
import ContactoAdmin from './ContactoAdmin.jsx'
import Cortes from './Cortes.jsx'
import Cupones from './Cupones.jsx'
import DepositosAdmin from './DepositosAdmin.jsx'
import DetalleRepartidor from './DetalleRepartidor.jsx'
import DetalleRestaurante from './DetalleRestaurante.jsx'
import Documentos from './Documentos.jsx'
import Emergencias from './Emergencias.jsx'
import FacturasAdmin from './FacturasAdmin.jsx'
import PedidosAdmin from './PedidosAdmin.jsx'
import ReclamosAdmin from './ReclamosAdmin.jsx'
import Repartidores from './Repartidores.jsx'
import Reglas from './Reglas.jsx'
import Reportes from './Reportes.jsx'
import Restaurantes from './Restaurantes.jsx'
import Solicitudes from './Solicitudes.jsx'
import SoporteAdmin from './SoporteAdmin.jsx'
import Tarifas from './Tarifas.jsx'

const SECCIONES = [
  ['pedidos', 'Pedidos'],
  ['solicitudes', 'Solicitudes'],
  ['restaurantes', 'Negocios'],
  ['repartidores', 'Repartidores'],
  ['documentos', 'Documentos'],
  ['clientes', 'Clientes'],
  ['tarifas', 'Tarifas'],
  ['reglas', 'Reglas'],
  ['cupones', 'Cupones'],
  ['cortes', 'Cortes'],
  ['depositos', 'Comprobantes'],
  ['facturas', 'Facturas'],
  ['reclamos', 'Reclamos'],
  ['soporte', 'Soporte'],
  ['contacto', 'Mensajes'],
  ['reportes', 'Reportes'],
]
const TITULOS = { ...Object.fromEntries(SECCIONES), pedidos: 'Pedidos del día', clientes: 'Clientes de la app', documentos: 'Documentos de repartidores', depositos: 'Comprobantes de repartidores', contacto: 'Mensajes de la página' }

function Pantalla({ ruta: { pantalla, id }, api }) {
  if (pantalla === 'restaurantes') return id ? <DetalleRestaurante key={id} api={api} id={id} /> : <Restaurantes api={api} />
  if (pantalla === 'repartidores') return id ? <DetalleRepartidor key={id} api={api} id={id} /> : <Repartidores api={api} />
  if (pantalla === 'solicitudes') return <Solicitudes api={api} />
  if (pantalla === 'documentos') return <Documentos api={api} />
  if (pantalla === 'clientes') return <Clientes api={api} />
  if (pantalla === 'tarifas') return <Tarifas api={api} />
  if (pantalla === 'reglas') return <Reglas api={api} />
  if (pantalla === 'cupones') return <Cupones api={api} />
  if (pantalla === 'cortes') return <Cortes api={api} />
  if (pantalla === 'depositos') return <DepositosAdmin api={api} />
  if (pantalla === 'facturas') return <FacturasAdmin api={api} />
  if (pantalla === 'reclamos') return <ReclamosAdmin api={api} />
  if (pantalla === 'soporte') return <SoporteAdmin api={api} />
  if (pantalla === 'contacto') return <ContactoAdmin api={api} />
  if (pantalla === 'reportes') return <Reportes api={api} />
  return <PedidosAdmin api={api} />
}

/** Con key={token}: cada sesión tiene su propia conexión con el servidor. */
function Contenido({ ruta, token, alPerderAcceso }) {
  const [api] = useState(() => crearApiAdmin(token, { alPerderAcceso }))
  return (
    <>
      <Emergencias obtener={api.obtenerEmergencias} />
      <Pantalla ruta={ruta} api={api} />
    </>
  )
}

/** Panel del administrador (#/admin/...). cerrar(mensaje) vuelve al acceso y lo muestra ahí. */
export default function AppAdmin({ ruta, token, cerrar }) {
  useTiempoReal('/api/admin/eventos', token)

  /** Un 401 atrasado de una sesión anterior no debe cerrar la actual. */
  function perderAcceso() {
    if (leerToken() === token) cerrar('Tu sesión venció. Vuelve a entrar.')
  }

  return (
    <div className="app app-admin app-lateral">
      <Encabezado titulo={TITULOS[ruta.pantalla]}>
        <button type="button" className="boton-salir" onClick={() => cerrar()}>Salir</button>
      </Encabezado>
      <Navegacion secciones={SECCIONES} base="#/admin/" activa={ruta.pantalla} arriba />
      <main>
        <Contenido key={token} ruta={ruta} token={token} alPerderAcceso={perderAcceso} />
      </main>
    </div>
  )
}
