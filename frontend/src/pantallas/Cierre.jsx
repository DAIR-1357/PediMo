import { useEffect, useState } from 'react'
import { avisoNoIncluidos, diaLocal, lineaEfectivo } from '../cierre.js'
import Aviso from '../componentes/Aviso.jsx'
import Renglones from '../componentes/Renglones.jsx'
import Secciones from '../componentes/Secciones.jsx'
import { formatoPesos } from '../formato.js'
import CuentaPedimo from './CuentaPedimo.jsx'
import Semana from './Semana.jsx'

function Dia({ vista, estado, acciones }) {
  const [dia, setDia] = useState(() => diaLocal(new Date()))
  const [cierre, setCierre] = useState(null)
  const [error, setError] = useState(null)
  const { sinConexion } = estado
  const aviso = avisoNoIncluidos(vista.cola)

  // Se vuelve a pedir al cambiar el día, al recuperar señal y después de cada sincronización.
  useEffect(() => {
    if (sinConexion) return
    let vigente = true
    acciones.obtenerCierre(dia).then(
      (datos) => {
        if (!vigente) return
        setCierre(datos)
        setError(null)
      },
      (e) => vigente && setError(e.message),
    )
    return () => {
      vigente = false
    }
  }, [acciones, dia, sinConexion, vista.ultimaSincronizacion])

  const visible = cierre?.dia === dia ? cierre : null
  const efectivo = visible && lineaEfectivo(visible.efectivoAEntregar.centavos)

  return (
    <>
      <label htmlFor="dia-cierre">Día</label>
      <input id="dia-cierre" type="date" value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
      {aviso && <Aviso role="status">{aviso}</Aviso>}
      {sinConexion && (
        <p className="nota">{visible ? 'Estos son los últimos montos recibidos.' : 'Para ver el cierre necesitas señal.'}</p>
      )}
      {error && !sinConexion && <Aviso tipo="error" role="alert">{error}</Aviso>}
      {visible && (
        <section className="tarjeta" aria-label="Montos del cierre">
          <p>{visible.pedidosEntregados === 1 ? '1 pedido entregado' : `${visible.pedidosEntregados} pedidos entregados`}</p>
          <dl className="montos montos-cierre">
            <dt className="monto-principal">{efectivo.etiqueta}</dt>
            <dd className="monto-principal">{efectivo.monto}</dd>
            <dt>Tus ganancias</dt>
            <dd>{formatoPesos(visible.ganancias.centavos)}</dd>
            {visible.propinas?.centavos > 0 && (
              <>
                <dt>De ellas, propinas</dt>
                <dd>{formatoPesos(visible.propinas.centavos)}</dd>
              </>
            )}
            {visible.prioridad?.centavos > 0 && (
              <>
                <dt>De ellas, entregas prioritarias</dt>
                <dd>{formatoPesos(visible.prioridad.centavos)}</dd>
              </>
            )}
            <dt>Total cobrado a clientes</dt>
            <dd>{formatoPesos(visible.totalCobrado.centavos)}</dd>
            {visible.cupones?.centavos > 0 && (
              <>
                <dt>Cupones que te abona Pedimo (ya contados arriba)</dt>
                <dd>{formatoPesos(visible.cupones.centavos)}</dd>
              </>
            )}
            <Renglones filas={[['Saldo de clientes que te abona Pedimo (ya contado arriba)', visible.saldos?.centavos]]} />
          </dl>
        </section>
      )}
    </>
  )
}

/** Su dinero: el cierre de un día, lo que ganó en la semana y su cuenta con Pedimo. */
export default function Cierre({ vista, estado, acciones }) {
  const { sinConexion } = estado
  return (
    <Secciones
      etiqueta="Tu dinero"
      secciones={[
        ['dia', 'Día', <Dia vista={vista} estado={estado} acciones={acciones} />],
        ['semana', 'Semana', <Semana obtener={acciones.obtenerGanancias} sinConexion={sinConexion} />],
        ['saldo', 'Mi saldo', <CuentaPedimo acciones={acciones} sinConexion={sinConexion} version={vista.ultimaSincronizacion} />],
      ]}
    />
  )
}
