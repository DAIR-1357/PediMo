import { useCallback, useState } from 'react'
import { enlaceAprobada } from '../../admin/activacion.js'
import { camposRepartidor, camposRestaurante, prepararRepartidor, prepararRestaurante } from '../../admin/datos.js'
import Aviso from '../../componentes/Aviso.jsx'
import Estado from '../../componentes/Estado.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoFechaHora } from '../../formato.js'
import { ubicacionWeb } from '../../plataforma.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import FormularioMotivo from '../FormularioMotivo.jsx'
import Mapa from '../Mapa.jsx'
import AvisoRechazo from './AvisoRechazo.jsx'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'
import DatosVehiculo from './DatosVehiculo.jsx'
import FormularioDatos from './FormularioDatos.jsx'
import Fotos from './Fotos.jsx'
import Rechazadas from './Rechazadas.jsx'

const FILTROS = [['PENDIENTE', 'Por revisar'], ['RECHAZADA', 'Rechazadas']]

function prepararAprobacion(esRepartidor, valores) {
  if (!esRepartidor) return prepararRestaurante(valores)
  if (valores.ine.trim() === '') throw new Error('Escribe la INE')
  return prepararRepartidor(valores)
}

function Solicitud({ api, solicitud: s, aprobar, rechazar }) {
  const [abierta, setAbierta] = useState(false)
  const esRepartidor = s.tipo === 'REPARTIDOR'

  return (
    <section className="tarjeta" aria-label={`Solicitud de ${s.nombre}`}>
      <p className="fila">
        <strong>{s.nombre}</strong>
        <Estado valor={s.tipo}>{esRepartidor ? 'Repartidor' : 'Negocio'}</Estado>
      </p>
      <p>WhatsApp: {s.telefono}</p>
      {s.invitadoPor && <p>Lo invitó {s.invitadoPor.nombre}, repartidor número {s.invitadoPor.id}.</p>}
      {esRepartidor ? <DatosVehiculo datos={s} /> : (
        <>
          {s.giro && <p>Giro: {s.giro}</p>}
          <p>{s.direccion}. Responsable: {s.contacto}</p>
          {s.ubicacion && <Mapa inicial={s.ubicacion} />}
        </>
      )}
      {s.fotos.length > 0
        ? <Fotos fotos={s.fotos} api={api} />
        : <Aviso>No trae documentos, así que no se puede aprobar. Recházala y pide que la corrija.</Aviso>}
      <p className="nota">Enviada el {formatoFechaHora(s.creadaEn)}</p>
      {!s.conCuenta && (
        <Aviso>Se envió sin verificar el teléfono, así que no se puede aprobar. Recházala y pide que se registre en Pedimo.</Aviso>
      )}
      {abierta ? (
        <>
          <p>
            {esRepartidor
              ? 'Abre los documentos, compara nombre y fecha de nacimiento, y copia la clave de elector de la INE.'
              : 'Abre los documentos y compara los datos.'}{' '}
            Entrará con el teléfono {s.telefono} y la contraseña que ya creó.
          </p>
          <FormularioDatos
            campos={esRepartidor ? camposRepartidor(undefined, s) : camposRestaurante(undefined, s)}
            textoGuardar="Confirmar aprobación"
            alGuardar={(valores) => aprobar(s.id, prepararAprobacion(esRepartidor, valores))}
            alCancelar={() => setAbierta(false)}
          />
        </>
      ) : (
        <>
          {s.conCuenta && s.fotos.length > 0 && <Boton onClick={() => setAbierta(true)}>Aprobar</Boton>}
          <FormularioMotivo
            textoAbrir="Rechazar"
            pregunta="¿Por qué se rechaza? Este motivo se incluirá en el mensaje de WhatsApp"
            textoConfirmar="Confirmar rechazo"
            alConfirmar={(motivo) => rechazar(s, motivo)}
          />
        </>
      )}
    </section>
  )
}

function PorRevisar({ api, filtro }) {
  const consulta = useConsulta(useCallback(() => api.obtenerSolicitudes(), [api]))
  const [aprobada, setAprobada] = useState(null) // { tipo, id, nombre, telefono }
  const [rechazada, setRechazada] = useState(null) // { id, nombre, telefono, motivo }
  const { recargar } = consulta

  async function aprobar(id, datos) {
    setAprobada(await api.aprobarSolicitud(id, datos))
    recargar()
  }

  async function rechazar({ id, nombre, telefono }, motivo) {
    await api.rechazarSolicitud(id, motivo)
    setRechazada({ id, nombre, telefono, motivo })
    recargar()
  }

  async function avisar() {
    await api.marcarAvisoRechazo(rechazada.id, true)
    setRechazada(null)
  }

  if (aprobada !== null) {
    return (
      <section className="tarjeta" aria-label="Solicitud aprobada">
        <h2>Solicitud aprobada</h2>
        <p>{aprobada.nombre} ya puede entrar con su teléfono y contraseña. Avísale al WhatsApp {aprobada.telefono}.</p>
        <a className="boton" href={enlaceAprobada(aprobada, ubicacionWeb())} target="_blank" rel="noreferrer">Enviar por WhatsApp</a>
        <button type="button" className="boton boton-secundario" onClick={() => setAprobada(null)}>Volver a solicitudes</button>
      </section>
    )
  }
  if (rechazada !== null) {
    return (
      <section className="tarjeta" aria-label="Solicitud rechazada">
        <h2>Solicitud rechazada</h2>
        <AvisoRechazo rechazo={rechazada} alAvisar={avisar} alTerminar={() => setRechazada(null)} />
      </section>
    )
  }
  return (
    <>
      {filtro}
      <ConConsulta consulta={consulta}>
        {(solicitudes) => (
          <>
            {solicitudes.length === 0 && <Vacio icono="solicitudes">No hay solicitudes por revisar.</Vacio>}
            <div className="rejilla">
              {solicitudes.map((s) => <Solicitud key={s.id} api={api} solicitud={s} aprobar={aprobar} rechazar={rechazar} />)}
            </div>
          </>
        )}
      </ConConsulta>
    </>
  )
}

export default function Solicitudes({ api }) {
  const [estado, setEstado] = useState('PENDIENTE')
  const filtro = (
    <>
      <label htmlFor="filtro-solicitudes">Mostrar</label>
      <select id="filtro-solicitudes" value={estado} onChange={(e) => setEstado(e.target.value)}>
        {FILTROS.map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
      </select>
    </>
  )
  return estado === 'RECHAZADA' ? <Rechazadas api={api} filtro={filtro} /> : <PorRevisar api={api} filtro={filtro} />
}
