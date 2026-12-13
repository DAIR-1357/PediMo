import { useCallback, useState } from 'react'
import Barras from '../componentes/Barras.jsx'
import Vacio from '../componentes/Vacio.jsx'
import { formatoHora, formatoPesos } from '../formato.js'
import { formatoDia, sumarDias } from '../restaurante/textos.js'
import { useConsulta } from '../restaurante/useConsulta.js'
import EstadoConsulta from './restaurante/EstadoConsulta.jsx'

const DIA_CORTO = new Intl.DateTimeFormat('es-MX', { weekday: 'long', timeZone: 'UTC' })
const nombreDia = (dia) => DIA_CORTO.format(new Date(`${dia}T00:00:00Z`))

function Totales({ total }) {
  return (
    <dl className="montos montos-cierre">
      <dt className="monto-principal">Ganaste</dt>
      <dd className="monto-principal">{formatoPesos(total.totalCentavos)}</dd>
      <dt>Envíos</dt>
      <dd>{formatoPesos(total.enviosCentavos)}</dd>
      <dt>Propinas</dt>
      <dd>{formatoPesos(total.propinasCentavos)}</dd>
      <dt>Entregas prioritarias</dt>
      <dd>{formatoPesos(total.prioridadCentavos)}</dd>
      {total.bonosCentavos > 0 && (
        <>
          <dt>Bonos de Pedimo</dt>
          <dd>{formatoPesos(total.bonosCentavos)}</dd>
        </>
      )}
    </dl>
  )
}

/** @param meta { entregas, bonoCentavos, llevas } */
function Meta({ meta: { entregas, bonoCentavos, llevas }, actual }) {
  const completa = llevas >= entregas
  const faltan = entregas - llevas
  return (
    <section className="tarjeta" aria-label="Meta de la semana">
      <h2>Meta de la semana</h2>
      <p>Entrega {entregas} pedidos de lunes a domingo y gana {formatoPesos(bonoCentavos)} más.</p>
      <progress className="avance" max={entregas} value={Math.min(llevas, entregas)} aria-label="Avance de la meta" />
      <p role="status">
        <strong>{llevas} de {entregas}.</strong>{' '}
        {completa && (actual ? 'Ya la completaste. El bono se suma a tu saldo el lunes.' : 'La completaste.')}
        {!completa && (actual ? `Te ${faltan === 1 ? 'falta 1' : `faltan ${faltan}`}.` : 'No se completó.')}
      </p>
    </section>
  )
}

function Pedido({ pedido: p }) {
  return (
    <li className="fila">
      <span>
        Pedido {p.id}, {p.negocio}
        <span className="nota nota-producto">
          {formatoDia(p.dia)}{p.terminadoEn && `, ${formatoHora(p.terminadoEn)}`}{!p.entregado && '. Se canceló, y de todos modos te lo pagamos'}
        </span>
      </span>
      <strong>{formatoPesos(p.totalCentavos)}</strong>
    </li>
  )
}

/** Ganancias de una semana, de lunes a domingo. */
export default function Semana({ obtener, sinConexion }) {
  const [semana, setSemana] = useState(null) // null: la actual, según el servidor
  const consulta = useConsulta(useCallback(() => obtener(semana), [obtener, semana]))
  const g = consulta.datos

  return (
    <>
      {sinConexion && <p className="nota">Para ver tus ganancias necesitas señal.</p>}
      {!sinConexion && <EstadoConsulta consulta={consulta} />}
      {g && (
        <>
          <div className="botones">
            <button type="button" className="boton boton-secundario" onClick={() => setSemana(sumarDias(g.desde, -7))}>Semana anterior</button>
            <button type="button" className="boton boton-secundario" disabled={g.actual} onClick={() => setSemana(sumarDias(g.desde, 7))}>Semana siguiente</button>
          </div>
          <section className="tarjeta" aria-label="Ganancias de la semana">
            <h2>Del {formatoDia(g.desde)} al {formatoDia(g.hasta)}</h2>
            <p>{g.total.pedidos === 1 ? '1 pedido' : `${g.total.pedidos} pedidos`}</p>
            <Totales total={g.total} />
          </section>
          {g.meta && <Meta meta={g.meta} actual={g.actual} />}
          {g.total.pedidos === 0 ? (
            <Vacio icono="cierre">No hay ganancias en esta semana.</Vacio>
          ) : (
            <>
              <section className="tarjeta">
                <h2>Por día</h2>
                <Barras
                  etiqueta="Ganancia por día"
                  filas={g.dias.map((d) => ({ id: d.dia, texto: nombreDia(d.dia), valor: d.totalCentavos, leyenda: formatoPesos(d.totalCentavos) }))}
                />
              </section>
              <section className="tarjeta">
                <h2>Tus pedidos</h2>
                <ul className="lista">{g.pedidos.map((p) => <Pedido key={p.id} pedido={p} />)}</ul>
              </section>
            </>
          )}
        </>
      )}
    </>
  )
}
