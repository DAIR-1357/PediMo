import { useCallback, useState } from 'react'
import { diaLocal } from '../../cierre.js'
import Icono from '../../componentes/Icono.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { contarPedidos, formatoDia, lunesDe, sumarDias, textoFranja } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import ConConsulta from '../admin/ConConsulta.jsx'

const pesosONada = (centavos) => (centavos === null ? 'Sin ventas' : formatoPesos(centavos))

/** Un dato de la semana y, debajo, el de la anterior. */
function Dato({ etiqueta, actual, anterior }) {
  return (
    <>
      <dt>{etiqueta}<span className="nota nota-producto">Semana anterior: {anterior}</span></dt>
      <dd>{actual}</dd>
    </>
  )
}

function Semana({ actual, anterior }) {
  return (
    <section className="tarjeta" aria-label="Resumen de la semana">
      <h2>Resumen</h2>
      <dl className="montos">
        <Dato etiqueta="Pedidos entregados" actual={actual.pedidos} anterior={anterior.pedidos} />
        <Dato etiqueta="Ventas" actual={formatoPesos(actual.ventasCentavos)} anterior={formatoPesos(anterior.ventasCentavos)} />
        <Dato etiqueta="Pedido promedio" actual={pesosONada(actual.promedioCentavos)} anterior={pesosONada(anterior.promedioCentavos)} />
        <Dato etiqueta="Rechazados" actual={actual.rechazados} anterior={anterior.rechazados} />
      </dl>
      {actual.sinRespuesta > 0 && <p className="nota">Rechazados solos porque no respondiste a tiempo: {actual.sinRespuesta}.</p>}
      <p className="nota">Las ventas son los productos de los pedidos entregados, antes de la comisión.</p>
    </section>
  )
}

function MasVendidos({ productos }) {
  return (
    <section className="tarjeta" aria-label="Productos más vendidos">
      <h2>Lo que más vendiste</h2>
      <ol className="lista">
        {productos.map((p) => (
          <li key={p.nombre} className="fila">
            <span>{p.cantidad} × {p.nombre}</span>
            <span>{formatoPesos(p.importeCentavos)}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Horas({ horas }) {
  return (
    <section className="tarjeta" aria-label="Horas con más pedidos">
      <h2>Tus horas con más pedidos</h2>
      <ul className="lista">
        {horas.map(({ hora, pedidos }) => (
          <li key={hora} className="fila">
            <span>{textoFranja(hora)}</span>
            <span>{contarPedidos(pedidos)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Cómo le fue al negocio en una semana, contra la anterior. Solo la abre el dueño. */
export default function Analisis({ api }) {
  const [dia, setDia] = useState(() => diaLocal(new Date()))
  const semana = lunesDe(dia)
  const consulta = useConsulta(useCallback(() => api.obtenerAnalisis(semana), [api, semana]))
  return (
    <>
      <a className="volver" href="#/restaurante/ventas"><Icono nombre="volver" />Volver a ventas</a>
      <label htmlFor="dia-analisis">Día</label>
      <input id="dia-analisis" type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
      <p className="nota">Semana del {formatoDia(semana)} al {formatoDia(sumarDias(semana, 6))}.</p>
      <ConConsulta consulta={consulta}>
        {({ actual, anterior }) => (
          <>
            <Semana actual={actual} anterior={anterior} />
            {actual.pedidos === 0 ? (
              <Vacio icono="ventas">Esta semana todavía no tiene pedidos entregados.</Vacio>
            ) : (
              <div className="rejilla">
                {actual.masVendidos.length > 0 && <MasVendidos productos={actual.masVendidos} />}
                <Horas horas={actual.horas} />
              </div>
            )}
          </>
        )}
      </ConConsulta>
    </>
  )
}
