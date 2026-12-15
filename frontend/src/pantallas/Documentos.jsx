import { useState } from 'react'
import Aviso from '../componentes/Aviso.jsx'
import Campo from '../componentes/Campo.jsx'
import Estado from '../componentes/Estado.jsx'
import { formatoFecha } from '../formato.js'
import { DOCUMENTOS, prepararDocumento, textoEstadoRevision } from '../repartidor/documentos.js'
import { nuevoIdRegistro } from '../restaurante/registro.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import CampoFoto from './CampoFoto.jsx'
import EstadoConsulta from './restaurante/EstadoConsulta.jsx'
import { useAccion } from './useAccion.js'

function Renovar({ tipo, enviar, alTerminar }) {
  const [idRegistro] = useState(nuevoIdRegistro) // el mismo si se reintenta
  const [fotos, setFotos] = useState({})
  const { ocupado, error, ejecutar } = useAccion()
  const { nombre, pide } = DOCUMENTOS[tipo]

  function guardar(evento) {
    evento.preventDefault()
    const venceEn = new FormData(evento.currentTarget).get('venceEn')
    ejecutar(async () => {
      await enviar(prepararDocumento({ tipo, venceEn, fotos, idRegistro }))
      alTerminar()
    })
  }

  return (
    <form className="formulario" aria-label={`Renovar ${nombre}`} onSubmit={guardar} noValidate>
      <Campo id={`vence-${tipo}`} name="venceEn" etiqueta="¿Cuándo vence el nuevo?" type="date" />
      {pide.map(([foto, etiqueta]) => (
        <CampoFoto key={foto} id={`foto-${foto}`} etiqueta={etiqueta} imagen={fotos[foto]} alCambiar={(imagen) => setFotos((f) => ({ ...f, [foto]: imagen }))} />
      ))}
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={alTerminar}>Volver</button>
        <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Enviando…' : 'Enviar a revisión'}</button>
      </div>
    </form>
  )
}

/** Vigencia de la licencia y el seguro, y cómo renovarlos. Solo para quien reparte en motocicleta. */
export default function Documentos({ perfil, obtener, enviar }) {
  const consulta = useConsulta(obtener)
  const [abierto, setAbierto] = useState(null)
  const revisiones = consulta.datos ?? []

  return (
    <section className="tarjeta" aria-label="Renovar documentos">
      <h2>Renovar documentos</h2>
      <p className="nota">Con la licencia o el seguro vencidos no puedes tomar pedidos. Manda el nuevo antes de que venza.</p>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos && Object.entries(DOCUMENTOS).map(([tipo, { nombre, campo }]) => {
        const ultima = revisiones.find((r) => r.tipo === tipo)
        const enRevision = ultima?.estado === 'PENDIENTE'
        return (
          <div key={tipo}>
            <div className="fila">
              <h3>{nombre}</h3>
              {ultima && <Estado valor={ultima.estado}>{textoEstadoRevision(ultima.estado)}</Estado>}
            </div>
            {perfil[campo] && <p>Vence el {formatoFecha(perfil[campo])}</p>}
            {ultima?.estado === 'RECHAZADA' && <Aviso tipo="error">No lo aceptamos: {ultima.motivoRechazo}</Aviso>}
            {enRevision ? (
              <p className="nota">Estamos revisando el nuevo. Te avisamos al terminar.</p>
            ) : abierto === tipo ? (
              <Renovar tipo={tipo} enviar={enviar} alTerminar={() => { setAbierto(null); consulta.recargar() }} />
            ) : (
              <button type="button" className="boton boton-secundario" onClick={() => setAbierto(tipo)}>Renovar {nombre.toLowerCase()}</button>
            )}
          </div>
        )
      })}
    </section>
  )
}
