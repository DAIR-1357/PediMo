import { useEffect, useState } from 'react'
import Aviso from '../componentes/Aviso.jsx'
import { formatoFechaHora, formatoPesos } from '../formato.js'
import { formatoDia } from '../restaurante/textos.js'
import PagarDeuda from './PagarDeuda.jsx'

const textoBono = (b) => (b.tipo === 'META' ? 'Meta de la semana' : `Invitaste a ${b.invitado}`)

function textoCancelacion({ causa, pagoCentavos, descuentoCentavos }) {
  if (causa === null) return 'En revisión'
  if (pagoCentavos > 0) return `Te pagamos ${formatoPesos(pagoCentavos)}`
  return descuentoCentavos > 0 ? `Se te descuentan ${formatoPesos(descuentoCentavos)}` : 'Sin cargo para ti'
}

/** @param limite { topeCentavos, bloqueado, cerca }; falta si el servidor es anterior */
function LimiteDeuda({ limite }) {
  if (limite?.bloqueado) return <Aviso>Llegaste al límite de {formatoPesos(limite.topeCentavos)}. Solo puedes tomar pedidos con tarjeta hasta que pagues.</Aviso>
  if (limite?.cerca) return <Aviso>Al deber {formatoPesos(limite.topeCentavos)} ya no podrás tomar pedidos en efectivo. Paga antes para no parar.</Aviso>
  return null
}

/** Saldo del repartidor con Pedimo. Necesita señal; `version` cambia cuando hay que volver a pedirlo. */
export default function CuentaPedimo({ acciones, sinConexion, version }) {
  const [cuenta, setCuenta] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    if (sinConexion) return
    let vigente = true
    acciones.obtenerCuenta().then(
      (datos) => {
        if (!vigente) return
        setCuenta(datos)
        setError(null)
      },
      (e) => vigente && setError(e.message),
    )
    return () => {
      vigente = false
    }
  }, [acciones, sinConexion, version])

  if (cuenta === null) {
    if (sinConexion) return <p className="nota">Para ver tu saldo necesitas señal.</p>
    return error ? <Aviso tipo="error" role="alert">{error}</Aviso> : <p className="nota">Cargando…</p>
  }
  const { pendienteCentavos: saldo, porPagarCentavos, limite, corte, pagos, cancelaciones, bonos = [], reembolsos = [] } = cuenta
  return (
    <>
    <section className="tarjeta" aria-label="Tu cuenta con Pedimo">
      <h2>Tu cuenta con Pedimo</h2>
      <p className="nota">Suma todos tus días, ya con lo que entregaste y lo que te pagamos.</p>
      <dl className="montos montos-cierre">
        <dt className="monto-principal">{saldo < 0 ? 'Pedimo te debe' : 'Te falta entregar'}</dt>
        <dd className="monto-principal">{formatoPesos(Math.abs(saldo))}</dd>
      </dl>
      <LimiteDeuda limite={limite} />
      {porPagarCentavos > 0 && <p>Te pagaremos {formatoPesos(porPagarCentavos)} a más tardar el {formatoDia(corte.plazoPago)}.</p>}
      {saldo < 0 && porPagarCentavos === 0 && <p>El corte se cierra el domingo y se paga a más tardar el martes.</p>}
      {cancelaciones.length > 0 && (
        <>
          <h3>Con tarjeta que no se entregaron</h3>
          <ul className="lista">
            {cancelaciones.map((c) => (
              <li key={c.pedidoId} className="fila">
                <span>Pedido {c.pedidoId}</span>
                <span>{textoCancelacion(c)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {reembolsos.length > 0 && (
        <>
          <h3>Devuelto a clientes por tu cuenta</h3>
          <ul className="lista">
            {reembolsos.map((r, i) => (
              <li key={i} className="fila">
                <span>Pedido {r.pedidoId}<span className="nota nota-producto">{formatoDia(r.dia)}</span></span>
                <strong>{formatoPesos(r.montoCentavos)}</strong>
              </li>
            ))}
          </ul>
          <p className="nota">Si no estás de acuerdo, escríbenos en Soporte.</p>
        </>
      )}
      {bonos.length > 0 && (
        <>
          <h3>Bonos</h3>
          <ul className="lista">
            {bonos.map((b) => (
              <li key={b.id} className="fila">
                <span>{textoBono(b)}<span className="nota nota-producto">{formatoDia(b.dia)}</span></span>
                <strong>{formatoPesos(b.montoCentavos)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
      {pagos.length > 0 && (
        <>
          <h3>Pagos que recibiste</h3>
          <ul className="lista">
            {pagos.map((p) => (
              <li key={p.id} className="fila">
                <span>
                  {formatoFechaHora(p.fecha)}
                  <span className="nota nota-producto">{p.comprobante}</span>
                </span>
                <strong>{formatoPesos(p.montoCentavos)}</strong>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
    {!sinConexion && <PagarDeuda saldoCentavos={saldo} obtener={acciones.obtenerDepositos} enviar={acciones.enviarDeposito} crearFicha={acciones.crearFicha} />}
    </>
  )
}
