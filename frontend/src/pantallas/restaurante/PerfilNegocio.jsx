import Datos from '../../componentes/Datos.jsx'
import Icono from '../../componentes/Icono.jsx'
import Identidad from '../../componentes/Identidad.jsx'
import Secciones from '../../componentes/Secciones.jsx'
import { SolicitarEliminacion } from '../EliminarCuenta.jsx'
import FotoRemota from '../FotoRemota.jsx'
import Mapa from '../Mapa.jsx'
import EstadoConsulta from './EstadoConsulta.jsx'

function seccionesDe(p, obtenerFoto) {
  const secciones = [
    ['datos', 'Datos', <Datos filas={[['Giro', p.giro], ['Contacto', p.contacto]]} />],
    ['ubicacion', 'Ubicación', (
      <>
        <Datos filas={[['Dirección', p.direccion]]} />
        {p.ubicacion && <Mapa key={`${p.ubicacion.latitud},${p.ubicacion.longitud}`} inicial={p.ubicacion} />}
      </>
    )],
  ]
  if (p.fotos.length > 0) {
    secciones.push(['fotos', 'Fotos', (
      <div className="fotos">
        {p.fotos.map((f) => <FotoRemota key={f.id} foto={f} etiqueta="Foto del negocio" obtener={obtenerFoto} />)}
      </div>
    )])
  }
  return secciones
}

/** Datos del negocio, de solo lectura. consulta: la del perfil, de useConsulta. */
export default function PerfilNegocio({ consulta, api, esEmpleado }) {
  const p = consulta.datos
  return (
    <>
      <EstadoConsulta consulta={consulta} />
      {p && (
        <section className="tarjeta" aria-label="Mi perfil">
          <Identidad nombre={p.nombre} resumen={p.giro} Nombre="h2" />
          <Secciones etiqueta="Secciones del perfil" secciones={seccionesDe(p, api.obtenerFoto)} />
          <p className="nota">Para cambiar estos datos, habla con {esEmpleado ? 'el dueño del negocio' : 'el administrador'}.</p>
        </section>
      )}
      {!esEmpleado && <a className="volver" href="#/restaurante/equipo"><Icono nombre="clientes" />Mi equipo</a>}
      {!esEmpleado && p && (
        <SolicitarEliminacion
          obtener={api.obtenerEliminacion} pedir={api.pedirEliminacion} retirar={api.retirarEliminacion}
          borra="Borramos tu contacto, dirección, INE, fotos, datos fiscales y el acceso de tu equipo, y el negocio deja de aparecer en la app. El nombre del negocio se queda en los pedidos."
        />
      )}
    </>
  )
}
