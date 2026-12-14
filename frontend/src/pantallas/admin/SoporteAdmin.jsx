import { useCallback, useId, useState } from 'react'
import { prepararReembolso, RESPONSABLES, textoConfirmarReembolso } from '../../admin/datos.js'
import Aviso from '../../componentes/Aviso.jsx'
import Campo from '../../componentes/Campo.jsx'
import Estado from '../../componentes/Estado.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoFechaHora, formatoPesos } from '../../formato.js'
import { enlacePunto } from '../../repartidor/navegacion.js'
import { formatoDia } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { enlaceRespuesta, textoCategoria, textoEstadoReporte, textoReembolso } from '../../soporte.js'
import { useBloqueo } from '../bloqueo.js'
import { useAccion } from '../useAccion.js'
import ChatPedido from './ChatPedido.jsx'
import ConConsulta from './ConConsulta.jsx'
import Fotos from './Fotos.jsx'

const FILTROS = [['ABIERTO', 'En revisión'], ['RESUELTO', 'Resueltos'], ['', 'Todos']]
const ROLES = { REPARTIDOR: ['Repartidor', 'repartidores'], RESTAURANTE: ['Negocio', 'restaurantes'], CLIENTE: ['Cliente', null] }

/** Cuánto se le devuelve al cliente y quién lo paga. @param maximos lo más que puede pagar cada quien, en centavos */
function Reembolso({ id, maximos, disabled }) {
  return (
    <fieldset className="formulario" disabled={disabled}>
      <legend>Devolverle dinero (opcional)</legend>
      <Campo id={`${id}-monto`} name="monto" etiqueta="Cuánto ($)" inputMode="decimal" autoComplete="off" ayuda="Va a la tarjeta con la que pagó. Si fue en efectivo, a su saldo para el siguiente pedido" />
      <fieldset className="opciones-lista" aria-label="Quién lo paga">
        {RESPONSABLES.filter(([valor]) => maximos[valor] > 0).map(([valor, texto]) => (
          <label key={valor}>
            <input type="radio" name="responsable" value={valor} />
            <span className="crece">{texto}</span>
            <span className="nota">Hasta {formatoPesos(maximos[valor])}</span>
          </label>
        ))}
      </fieldset>
    </fieldset>
  )
}

/** Con reembolso se confirma antes: mueve dinero y no se puede deshacer. @param maximos null si no se puede devolver dinero */
function Resolver({ maximos, alResolver }) {
  const [porConfirmar, setPorConfirmar] = useState(null) // { respuesta, reembolso }
  const id = useId()
  const bloqueado = useBloqueo()
  const { ocupado, error, ejecutar } = useAccion()
  const conReembolso = maximos !== null && Object.values(maximos).some((m) => m > 0)

  function enviar(evento) {
    evento.preventDefault()
    const { respuesta, monto = '', responsable } = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(async () => {
      if (respuesta.trim() === '') throw new Error('Falta la respuesta')
      const reembolso = prepararReembolso({ monto, responsable }, maximos)
      if (reembolso) setPorConfirmar({ respuesta, reembolso })
      else await alResolver(respuesta)
    })
  }

  return (
    <form className="formulario" onSubmit={enviar} noValidate>
      <label htmlFor={id}>Respuesta. La verá quien reportó.</label>
      <textarea id={id} name="respuesta" rows={2} maxLength={1000} readOnly={porConfirmar !== null} aria-invalid={error !== null} />
      {conReembolso && <Reembolso id={id} maximos={maximos} disabled={porConfirmar !== null} />}
      {porConfirmar && <Aviso role="status">{textoConfirmarReembolso(porConfirmar.reembolso)}</Aviso>}
      {error && <p className="texto-error" role="alert">{error}</p>}
      {porConfirmar ? (
        <div className="botones">
          <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={() => setPorConfirmar(null)}>Volver</button>
          <button
            type="button" className="boton" disabled={ocupado || bloqueado}
            onClick={() => ejecutar(() => alResolver(porConfirmar.respuesta, porConfirmar.reembolso))}
          >
            Devolver {formatoPesos(porConfirmar.reembolso.montoCentavos)} y resolver
          </button>
        </div>
      ) : (
        <button type="submit" className="boton" disabled={ocupado || bloqueado}>Marcar resuelto</button>
      )}
    </form>
  )
}

const textoResponsable = ({ responsable }) => `Lo paga: ${RESPONSABLES.find(([valor]) => valor === responsable)?.[1]}.`

function Reporte({ reporte: r, resolver, api }) {
  const [rol, ruta] = ROLES[r.autor.rol]
  return (
    <li className="tarjeta">
      <div className="fila">
        <h2>Reporte {r.id}</h2>
        <Estado valor={r.estado}>{textoEstadoReporte(r.estado)}</Estado>
      </div>
      <div>
        <p><strong>{textoCategoria(r.categoria)}</strong></p>
        <p>{rol}: {ruta ? <a href={`#/admin/${ruta}/${r.autor.id}`}>{r.autor.nombre}</a> : r.autor.nombre}</p>
        {r.pedidoId && <p>Pedido {r.pedidoId}, {formatoDia(r.diaPedido)}</p>}
      </div>
      <p className="texto-libre">{r.descripcion}</p>
      {r.ubicacion && <a className="boton boton-secundario" href={enlacePunto(r.ubicacion)} target="_blank" rel="noreferrer">Ver dónde estaba</a>}
      <Fotos fotos={r.fotos} api={api} />
      {r.tieneChat && <ChatPedido pedidoId={r.pedidoId} obtener={api.obtenerChat} />}
      <p className="nota">Enviado el {formatoFechaHora(r.creadoEn)}</p>
      {r.autor.telefono && (
        <a className="boton boton-secundario" href={enlaceRespuesta(r)} target="_blank" rel="noreferrer">Escribir por WhatsApp</a>
      )}
      {r.estado === 'ABIERTO' ? (
        <Resolver maximos={r.maximosReembolso} alResolver={(respuesta, reembolso) => resolver(r.id, respuesta, reembolso)} />
      ) : (
        <>
          <p className="texto-libre"><strong>Respuesta:</strong> {r.respuesta}</p>
          {r.reembolso && <p>{textoReembolso(r.reembolso, true)} {textoResponsable(r.reembolso)}</p>}
          <p className="nota">Resuelto el {formatoFechaHora(r.resueltoEn)}</p>
        </>
      )}
    </li>
  )
}

export default function SoporteAdmin({ api }) {
  const [estado, setEstado] = useState('ABIERTO')
  const consulta = useConsulta(useCallback(() => api.obtenerReportesSoporte(estado), [api, estado]))

  async function resolver(id, respuesta, reembolso) {
    await api.resolverReporteSoporte(id, respuesta, reembolso)
    consulta.recargar()
  }

  return (
    <>
      <label htmlFor="filtro-soporte">Mostrar</label>
      <select id="filtro-soporte" value={estado} onChange={(e) => setEstado(e.target.value)}>
        {FILTROS.map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
      </select>
      <p className="nota">A un cliente se le devuelve dinero aquí, al resolver su reporte. Si el negocio ya se lo devolvió por su cuenta, regístrale un reclamo desde <a href="#/admin/pedidos">Pedidos</a>: se le abona en su corte.</p>
      <ConConsulta consulta={consulta}>
        {(reportes) => (
          <>
            {reportes.length === 0 && <Vacio icono="soporte">No hay reportes que mostrar.</Vacio>}
            <ul className="lista rejilla">
              {reportes.map((r) => <Reporte key={`${r.id}-${r.estado}`} reporte={r} resolver={resolver} api={api} />)}
            </ul>
          </>
        )}
      </ConConsulta>
    </>
  )
}
