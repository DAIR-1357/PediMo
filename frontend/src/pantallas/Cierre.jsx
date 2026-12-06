import { useEffect, useState } from 'react'
import { avisoNoIncluidos, diaLocal, lineaEfectivo } from '../cierre.js'
import { formatoPesos } from '../formato.js'

export default function Cierre({ vista, estado, acciones }) {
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
      {aviso && <p className="aviso aviso-alerta" role="status">{aviso}</p>}
      {sinConexion && (
        <p className="nota">{visible ? 'Estos son los últimos montos recibidos.' : 'Para ver el cierre necesitas señal.'}</p>
      )}
      {error && !sinConexion && <p className="aviso aviso-error" role="alert">{error}</p>}
      {visible && (
        <section className="tarjeta" aria-label="Montos del cierre">
          <p>{visible.pedidosEntregados === 1 ? '1 pedido entregado' : `${visible.pedidosEntregados} pedidos entregados`}</p>
          <dl className="montos montos-cierre">
            <dt>{efectivo.etiqueta}</dt>
            <dd>{efectivo.monto}</dd>
            <dt>Tus ganancias</dt>
            <dd>{formatoPesos(visible.ganancias.centavos)}</dd>
            <dt>Total cobrado a clientes</dt>
            <dd>{formatoPesos(visible.totalCobrado.centavos)}</dd>
          </dl>
        </section>
      )}
    </>
  )
}
