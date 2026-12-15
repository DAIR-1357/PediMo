import Datos from '../../componentes/Datos.jsx'
import Estado from '../../componentes/Estado.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoFecha, formatoFechaHora } from '../../formato.js'
import { DOCUMENTOS, nombreRevision, textoEstadoRevision } from '../../repartidor/documentos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import FormularioMotivo from '../FormularioMotivo.jsx'
import ConConsulta from './ConConsulta.jsx'
import Confirmacion from './Confirmacion.jsx'
import Fotos from './Fotos.jsx'

/** Qué revisar antes de aprobar. */
function preguntaAprobar({ tipo, venceEn, rostro }) {
  if (DOCUMENTOS[tipo]) return `Revisa que la foto se lea y que la fecha sea la del documento: ${formatoFecha(venceEn)}. Reemplaza al anterior.`
  const comparar = rostro ? 'Compárala con su foto de perfil' : 'No tiene foto de perfil: compárala con su INE'
  return tipo === 'SELFIE' ? `${comparar}. ¿Es la misma persona?` : `${comparar}. Si es la misma persona, reemplaza a la actual.`
}

function Documento({ revision: r, api, alResolver }) {
  const resolver = (accion) => async (...datos) => {
    await accion(r.id, ...datos)
    alResolver()
  }
  return (
    <li className="tarjeta">
      <div className="fila">
        <h3><a href={`#/admin/repartidores/${r.repartidor.id}`}>{r.repartidor.nombre}</a></h3>
        <Estado valor={r.estado}>{textoEstadoRevision(r.estado)}</Estado>
      </div>
      <Datos filas={[
        ['Documento', nombreRevision(r.tipo)], ['Vence', r.venceEn && formatoFecha(r.venceEn)], ['Enviado', formatoFechaHora(r.creadaEn)], ['Motivo', r.motivoRechazo],
      ]} />
      <Fotos fotos={r.fotos} api={api} nombre={DOCUMENTOS[r.tipo] ? 'fotos' : 'foto enviada'} />
      {r.estado === 'PENDIENTE' && r.rostro && <Fotos fotos={[r.rostro]} api={api} nombre="foto de perfil" />}
      {r.estado === 'PENDIENTE' && (
        <>
          <Confirmacion
            textoAbrir="Aprobar"
            pregunta={preguntaAprobar(r)}
            textoConfirmar="Confirmar aprobación"
            alConfirmar={resolver(api.aprobarRevision)}
          />
          <FormularioMotivo textoAbrir="Rechazar" pregunta={`¿Por qué? Lo lee el repartidor y puede mandarlo otra vez.${r.tipo === 'SELFIE' ? ' Mientras, no puede tomar pedidos.' : ''}`} textoConfirmar="Rechazar documento" alConfirmar={resolver(api.rechazarRevision)} />
        </>
      )}
    </li>
  )
}

/** Lo que los repartidores mandan desde la app: licencia, seguro, foto de perfil nueva y selfies. */
export default function Documentos({ api }) {
  const consulta = useConsulta(api.obtenerRevisiones)
  return (
    <ConConsulta consulta={consulta}>
      {({ pendientes, resueltas }) => (
        <>
          <p className="nota">Con la licencia o el seguro vencidos, o una selfie rechazada, el repartidor no puede tomar pedidos hasta que apruebes lo nuevo.</p>
          {pendientes.length === 0 && <Vacio icono="solicitudes">No hay documentos por revisar.</Vacio>}
          <ul className="lista rejilla">{pendientes.map((r) => <Documento key={r.id} revision={r} api={api} alResolver={consulta.recargar} />)}</ul>
          {resueltas.length > 0 && (
            <section className="contenido" aria-labelledby="documentos-resueltos">
              <h2 id="documentos-resueltos">Ya revisados</h2>
              <ul className="lista rejilla">{resueltas.map((r) => <Documento key={r.id} revision={r} api={api} />)}</ul>
            </section>
          )}
        </>
      )}
    </ConConsulta>
  )
}
