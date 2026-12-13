import { formatoPesos } from '../../formato.js'
import { formatoDia } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import ConConsulta from './ConConsulta.jsx'
import CuentaBancariaRepartidor from './CuentaBancariaRepartidor.jsx'

/** A quién le debe Pedimo por envíos con tarjeta. El pago se registra en la cuenta de cada repartidor. */
export default function PagosRepartidores({ api }) {
  const consulta = useConsulta(api.obtenerPagosRepartidores)
  return (
    <section className="contenido" aria-label="Pagos a repartidores">
      <h2>Pagos a repartidores</h2>
      <ConConsulta consulta={consulta}>
        {({ corte, repartidores }) =>
          repartidores.length === 0 ? (
            <p className="nota">Pedimo no le debe a ningún repartidor.</p>
          ) : (
            <>
              <p>Corte del {formatoDia(corte.desde)} al {formatoDia(corte.hasta)}. Plazo de pago: {formatoDia(corte.plazoPago)}.</p>
              <ul className="lista rejilla">
                {repartidores.map((r) => (
                  <li key={r.id} className="tarjeta">
                    <h3>{r.nombre}</h3>
                    <dl className="montos">
                      <dt>Por pagar de este corte</dt>
                      <dd>{formatoPesos(r.porPagarCentavos)}</dd>
                      <dt>Total que se le debe hoy</dt>
                      <dd>{formatoPesos(r.debeCentavos)}</dd>
                    </dl>
                    <CuentaBancariaRepartidor cuenta={r.cuentaBancaria} />
                    <a className="boton boton-secundario" href={`#/admin/repartidores/${r.id}`}>Ver su cuenta y pagar</a>
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </ConConsulta>
    </section>
  )
}
