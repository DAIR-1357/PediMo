import { useCallback, useState } from 'react'
import { camposRepartidor, camposRestaurante, prepararRepartidor, prepararRestaurante } from '../../admin/datos.js'
import { formatoFechaHora } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import FormularioMotivo from '../FormularioMotivo.jsx'
import Mapa from '../Mapa.jsx'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'
import DatosVehiculo from './DatosVehiculo.jsx'
import EnlaceWhatsApp from './EnlaceWhatsApp.jsx'
import FormularioDatos from './FormularioDatos.jsx'
import Fotos from './Fotos.jsx'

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
        <span className="estado">{esRepartidor ? 'Repartidor' : 'Negocio'}</span>
      </p>
      <p>WhatsApp: {s.telefono}</p>
      {esRepartidor ? <DatosVehiculo datos={s} /> : (
        <>
          {s.giro && <p>Giro: {s.giro}</p>}
          <p>{s.direccion}. Responsable: {s.contacto}</p>
          {s.ubicacion && <Mapa inicial={s.ubicacion} />}
        </>
      )}
      {s.fotos.length > 0
        ? <Fotos fotos={s.fotos} api={api} />
        : <p className="aviso aviso-alerta">No trae documentos, así que no se puede aprobar. Recházala y pide que envíe otra.</p>}
      <p className="nota">Enviada el {formatoFechaHora(s.creadaEn)}</p>
      {s.cuentaExistente && (
        <p className="aviso aviso-alerta">
          Con este teléfono ya entra el {s.cuentaExistente}, y cada teléfono abre una sola cuenta. Para aprobarla, la persona debe enviar
          otra solicitud con un teléfono distinto.
        </p>
      )}
      {abierta ? (
        <>
          <p>
            {esRepartidor
              ? 'Abre los documentos, compara nombre y fecha de nacimiento, y copia la clave de elector de la INE.'
              : 'Abre los documentos y compara los datos.'}{' '}
            Entrará con el teléfono {s.telefono}.
          </p>
          <FormularioDatos
            campos={esRepartidor ? camposRepartidor(undefined, s) : camposRestaurante(undefined, s)}
            textoGuardar="Aprobar y crear cuenta"
            alGuardar={(valores) => aprobar(s.id, prepararAprobacion(esRepartidor, valores))}
            alCancelar={() => setAbierta(false)}
          />
        </>
      ) : (
        <>
          {!s.cuentaExistente && s.fotos.length > 0 && <Boton onClick={() => setAbierta(true)}>Aprobar</Boton>}
          <FormularioMotivo
            textoAbrir="Rechazar"
            pregunta="¿Por qué se rechaza?"
            textoConfirmar="Confirmar rechazo"
            alConfirmar={(motivo) => rechazar(s.id, motivo)}
          />
        </>
      )}
    </section>
  )
}

export default function Solicitudes({ api }) {
  const consulta = useConsulta(useCallback(() => api.obtenerSolicitudes(), [api]))
  const [aprobada, setAprobada] = useState(null) // { tipo, id, nombre, activacion }
  const { recargar } = consulta

  async function aprobar(id, datos) {
    setAprobada(await api.aprobarSolicitud(id, datos))
    recargar()
  }

  async function rechazar(id, motivo) {
    await api.rechazarSolicitud(id, motivo)
    recargar()
  }

  // Sola en la pantalla: aprobar otra antes de enviarlo haría perder este enlace.
  if (aprobada !== null) {
    return (
      <section className="tarjeta" aria-label="Cuenta creada">
        <h2>Cuenta creada</h2>
        <EnlaceWhatsApp nombre={aprobada.nombre} activacion={aprobada.activacion} alTerminar={() => setAprobada(null)} />
      </section>
    )
  }
  return (
    <ConConsulta consulta={consulta}>
      {(solicitudes) => (
        <>
          {solicitudes.length === 0 && <p className="vacio">No hay solicitudes por revisar.</p>}
          <div className="rejilla">
            {solicitudes.map((s) => <Solicitud key={s.id} api={api} solicitud={s} aprobar={aprobar} rechazar={rechazar} />)}
          </div>
        </>
      )}
    </ConConsulta>
  )
}
