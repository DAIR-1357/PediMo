import { useCallback, useState } from 'react'
import Estado from '../../componentes/Estado.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoFechaHora } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { abrirChat } from '../../whatsapp.js'
import { useAccion } from '../useAccion.js'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'

const FILTROS = [['PENDIENTE', 'Pendientes'], ['ATENDIDO', 'Atendidos']]
const MOTIVOS = { DUDA: 'Tiene una duda', NEGOCIO: 'Tiene un negocio', REPARTIDOR: 'Quiere repartir', OTRO: 'Otro motivo' }

function Mensaje({ mensaje: m, atender }) {
  const { ocupado, error, ejecutar } = useAccion()
  const saludo = `Hola, ${m.nombre}. Te escribo de Pedimo por el mensaje que nos dejaste en la página.`
  return (
    <li className="tarjeta">
      <div className="fila">
        <h2>{m.nombre}</h2>
        <Estado valor={m.atendidoEn ? 'RESUELTO' : 'ABIERTO'}>{m.atendidoEn ? 'Atendido' : 'Pendiente'}</Estado>
      </div>
      <p><strong>{MOTIVOS[m.motivo] ?? m.motivo}</strong></p>
      <p className="texto-libre">{m.mensaje}</p>
      <p className="nota">Enviado el {formatoFechaHora(m.creadoEn)}</p>
      {m.telefono && (
        <a className="boton boton-secundario" href={abrirChat(m.telefono, saludo)} target="_blank" rel="noreferrer">WhatsApp al {m.telefono}</a>
      )}
      {m.correo && (
        <a className="boton boton-secundario" href={`mailto:${encodeURIComponent(m.correo)}?subject=${encodeURIComponent('Tu mensaje a Pedimo')}&body=${encodeURIComponent(saludo)}`}>Correo a {m.correo}</a>
      )}
      {error && <p className="texto-error" role="alert">{error}</p>}
      {m.atendidoEn ? (
        <p className="nota">Atendido el {formatoFechaHora(m.atendidoEn)}</p>
      ) : (
        <Boton disabled={ocupado} onClick={() => ejecutar(() => atender(m.id))}>Marcar atendido</Boton>
      )}
    </li>
  )
}

/** Lo que escriben en el formulario de la página pública (landing/). */
export default function ContactoAdmin({ api }) {
  const [estado, setEstado] = useState('PENDIENTE')
  const consulta = useConsulta(useCallback(() => api.obtenerMensajesContacto(estado), [api, estado]))

  async function atender(id) {
    await api.atenderMensajeContacto(id)
    consulta.recargar()
  }

  return (
    <>
      <label htmlFor="filtro-contacto">Mostrar</label>
      <select id="filtro-contacto" value={estado} onChange={(e) => setEstado(e.target.value)}>
        {FILTROS.map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
      </select>
      <p className="nota">El teléfono y el correo no están verificados. Los atendidos se borran a los 90 días.</p>
      <ConConsulta consulta={consulta}>
        {(mensajes) => (
          <>
            {mensajes.length === 0 && <Vacio icono="contacto">No hay mensajes que mostrar.</Vacio>}
            <ul className="lista rejilla">
              {mensajes.map((m) => <Mensaje key={m.id} mensaje={m} atender={atender} />)}
            </ul>
          </>
        )}
      </ConConsulta>
    </>
  )
}
