import { useRef, useState } from 'react'
import Aviso from '../componentes/Aviso.jsx'
import Campo from '../componentes/Campo.jsx'
import ContactoSoporte from '../componentes/ContactoSoporte.jsx'
import Estado from '../componentes/Estado.jsx'
import Vacio from '../componentes/Vacio.jsx'
import { formatoFechaHora } from '../formato.js'
import { nuevoIdRegistro } from '../restaurante/registro.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import { CATEGORIAS, CONTACTO, enlaceSoporte, prepararReporte, textoCategoria, textoEstadoReporte } from '../soporte.js'
import EstadoConsulta from './restaurante/EstadoConsulta.jsx'
import { useAccion } from './useAccion.js'

function Formulario({ pedidoId, enviar }) {
  const [categoria, setCategoria] = useState(pedidoId ? 'PEDIDO' : '')
  const intento = useRef({})
  const { ocupado, error, ejecutar } = useAccion()

  function alEnviar(evento) {
    evento.preventDefault()
    const valores = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(async () => {
      const reporte = prepararReporte(valores)
      // Reintentar lo mismo no lo duplica. Si cambió algo es otro reporte: con el mismo id se perdería la corrección.
      const contenido = JSON.stringify(reporte)
      if (intento.current.contenido !== contenido) intento.current = { contenido, idRegistro: nuevoIdRegistro() }
      await enviar({ ...reporte, idRegistro: intento.current.idRegistro })
    })
  }

  return (
    <form className="tarjeta" aria-label="Reportar un problema" onSubmit={alEnviar} noValidate>
      <h2>Reportar un problema</h2>
      <Campo id="categoria" etiqueta="¿Qué pasó?">
        <select id="categoria" name="categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          <option value="">Elige una opción</option>
          {CATEGORIAS.map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
        </select>
      </Campo>
      {categoria === 'ACCIDENTE' && (
        <Aviso tipo="error" role="alert">
          Si hay heridos o peligro, llama primero al <a href="tel:911">911</a>. Este reporte no se atiende al momento.
        </Aviso>
      )}
      <Campo id="pedido" name="pedido" etiqueta="Número de pedido (opcional)" inputMode="numeric" autoComplete="off" defaultValue={pedidoId ?? ''} />
      <Campo id="descripcion" etiqueta="Cuéntanos qué pasó" ayuda="No escribas contraseñas ni claves de entrega.">
        <textarea id="descripcion" name="descripcion" rows={4} maxLength={1000} aria-describedby="descripcion-ayuda" />
      </Campo>
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Enviando…' : 'Enviar reporte'}</button>
    </form>
  )
}

function Enviado({ reporte, alTerminar }) {
  return (
    <section className="tarjeta" role="status">
      <h2>Recibimos tu reporte {reporte.id}</h2>
      <p>La respuesta aparecerá en esta pantalla, en "Mis reportes".</p>
      {CONTACTO && (
        <>
          <p>Si es urgente, avísanos también por WhatsApp.</p>
          <a className="boton" href={enlaceSoporte(CONTACTO.telefono, reporte)} target="_blank" rel="noreferrer">Avisar por WhatsApp</a>
        </>
      )}
      <button type="button" className="boton boton-secundario" onClick={alTerminar}>Reportar otro problema</button>
    </section>
  )
}

function Reporte({ reporte: r }) {
  return (
    <li className="tarjeta">
      <div className="fila">
        <h3>Reporte {r.id}</h3>
        <Estado valor={r.estado}>{textoEstadoReporte(r.estado)}</Estado>
      </div>
      <p>{textoCategoria(r.categoria)}{r.pedidoId && `, pedido ${r.pedidoId}`}</p>
      <p className="texto-libre">{r.descripcion}</p>
      {r.respuesta && <p className="texto-libre"><strong>Respuesta:</strong> {r.respuesta}</p>}
      <p className="nota">Enviado el {formatoFechaHora(r.creadoEn)}</p>
    </li>
  )
}

/**
 * Ayuda del repartidor y del negocio: contacto, reporte nuevo y los anteriores. Usar con key={pedidoId}.
 * @param obtener debe ser estable (useConsulta)
 * @param pedidoId pedido desde el que se abrió, si hay
 */
export default function Soporte({ obtener, enviar, pedidoId }) {
  const consulta = useConsulta(obtener)
  const [enviado, setEnviado] = useState(null)

  async function alEnviar(datos) {
    setEnviado(await enviar(datos))
    consulta.recargar()
  }

  return (
    <>
      <ContactoSoporte />
      {enviado ? <Enviado reporte={enviado} alTerminar={() => setEnviado(null)} /> : <Formulario pedidoId={pedidoId} enviar={alEnviar} />}
      <h2>Mis reportes</h2>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos?.length === 0 && <Vacio icono="soporte">No has enviado reportes.</Vacio>}
      <ul className="lista rejilla">{consulta.datos?.map((r) => <Reporte key={r.id} reporte={r} />)}</ul>
    </>
  )
}
