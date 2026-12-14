import { useRef, useState } from 'react'
import Aviso from '../componentes/Aviso.jsx'
import Campo from '../componentes/Campo.jsx'
import ContactoSoporte from '../componentes/ContactoSoporte.jsx'
import Estado from '../componentes/Estado.jsx'
import Vacio from '../componentes/Vacio.jsx'
import { formatoFechaHora } from '../formato.js'
import { nuevoIdRegistro } from '../restaurante/registro.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import {
  CATEGORIAS, CATEGORIAS_CLIENTE, CONTACTO, enlaceSoporte, MAX_FOTOS_REPORTE, prepararReporte, textoCategoria, textoEstadoReporte, textoReembolso,
} from '../soporte.js'
import CampoFoto from './CampoFoto.jsx'
import EstadoConsulta from './restaurante/EstadoConsulta.jsx'
import { useAccion } from './useAccion.js'

/** Hasta 3, de una en una. @param fotos JPEG en base64 */
function Fotos({ fotos, setFotos }) {
  const campos = [...fotos, undefined].slice(0, MAX_FOTOS_REPORTE)
  return campos.map((imagen, i) => (
    <div key={i} className="campo">
      <CampoFoto id={`foto-${i}`} etiqueta={`Foto ${i + 1} (opcional)`} imagen={imagen} alCambiar={(nueva) => setFotos((actuales) => Object.assign([...actuales], { [i]: nueva }))} />
      {imagen && (
        <button type="button" className="boton boton-secundario" onClick={() => setFotos((actuales) => actuales.filter((_, j) => j !== i))}>Quitar foto {i + 1}</button>
      )}
    </div>
  ))
}

function Formulario({ pedidoId, deCliente, enviar }) {
  const [categoria, setCategoria] = useState(pedidoId && !deCliente ? 'PEDIDO' : '')
  const [fotos, setFotos] = useState([])
  const intento = useRef({})
  const { ocupado, error, ejecutar } = useAccion()

  function alEnviar(evento) {
    evento.preventDefault()
    const valores = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(async () => {
      const reporte = { ...prepararReporte(valores), ...(deCliente ? { fotos: fotos.map((imagen) => ({ tipo: 'REPORTE', imagen })) } : {}) }
      // Reintentar lo mismo no lo duplica. Si cambió algo es otro reporte: con el mismo id se perdería la corrección.
      const contenido = JSON.stringify(reporte)
      if (intento.current.contenido !== contenido) intento.current = { contenido, idRegistro: nuevoIdRegistro() }
      await enviar({ ...reporte, idRegistro: intento.current.idRegistro })
    })
  }

  return (
    <form className="tarjeta" aria-label="Reportar un problema" onSubmit={alEnviar} noValidate>
      <h2>{deCliente ? `Problema con el pedido ${pedidoId}` : 'Reportar un problema'}</h2>
      <Campo id="categoria" etiqueta="¿Qué pasó?">
        <select id="categoria" name="categoria" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
          <option value="">Elige una opción</option>
          {(deCliente ? CATEGORIAS_CLIENTE : CATEGORIAS).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
        </select>
      </Campo>
      {categoria === 'ACCIDENTE' && (
        <Aviso tipo="error" role="alert">
          Si hay heridos o peligro, llama primero al <a href="tel:911">911</a>. Este reporte no se atiende al momento.
        </Aviso>
      )}
      {deCliente ? (
        <input type="hidden" name="pedido" value={pedidoId} />
      ) : (
        <Campo id="pedido" name="pedido" etiqueta="Número de pedido (opcional)" inputMode="numeric" autoComplete="off" defaultValue={pedidoId ?? ''} />
      )}
      <Campo id="descripcion" etiqueta="Cuéntanos qué pasó" ayuda="No escribas contraseñas ni claves de entrega.">
        <textarea id="descripcion" name="descripcion" rows={4} maxLength={1000} aria-describedby="descripcion-ayuda" />
      </Campo>
      {deCliente && <Fotos fotos={fotos} setFotos={setFotos} />}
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

function Reporte({ reporte: r, categorias }) {
  return (
    <li className="tarjeta">
      <div className="fila">
        <h3>Reporte {r.id}</h3>
        <Estado valor={r.estado}>{textoEstadoReporte(r.estado)}</Estado>
      </div>
      <p>{textoCategoria(r.categoria, categorias)}{r.pedidoId && `, pedido ${r.pedidoId}`}</p>
      <p className="texto-libre">{r.descripcion}</p>
      {r.respuesta && <p className="texto-libre"><strong>Respuesta:</strong> {r.respuesta}</p>}
      {r.reembolso && <p><strong>{textoReembolso(r.reembolso)}</strong></p>}
      <p className="nota">Enviado el {formatoFechaHora(r.creadoEn)}{r.fotos.length > 0 && `, con ${r.fotos.length === 1 ? '1 foto' : `${r.fotos.length} fotos`}`}</p>
    </li>
  )
}

/**
 * Ayuda del repartidor, del negocio y del cliente: contacto, reporte nuevo y los anteriores. Usar con key={pedidoId}.
 * @param obtener debe ser estable (useConsulta)
 * @param pedidoId pedido desde el que se abrió, si hay
 * @param deCliente solo reporta desde un pedido, y puede mandar fotos
 */
export default function Soporte({ obtener, enviar, pedidoId, deCliente = false }) {
  const consulta = useConsulta(obtener)
  const [enviado, setEnviado] = useState(null)

  async function alEnviar(datos) {
    setEnviado(await enviar(datos))
    consulta.recargar()
  }

  return (
    <>
      <ContactoSoporte />
      {enviado && <Enviado reporte={enviado} alTerminar={() => setEnviado(null)} />}
      {!enviado && (pedidoId || !deCliente) && <Formulario pedidoId={pedidoId} deCliente={deCliente} enviar={alEnviar} />}
      {deCliente && !pedidoId && <p>Para reportar un problema, abre el pedido en <a href="#/c/pedidos">Mis pedidos</a>.</p>}
      <h2>Mis reportes</h2>
      <EstadoConsulta consulta={consulta} />
      {consulta.datos?.length === 0 && <Vacio icono="soporte">No has enviado reportes.</Vacio>}
      <ul className="lista rejilla">{consulta.datos?.map((r) => <Reporte key={r.id} reporte={r} categorias={deCliente ? CATEGORIAS_CLIENTE : CATEGORIAS} />)}</ul>
    </>
  )
}
