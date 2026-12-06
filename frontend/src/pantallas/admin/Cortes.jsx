import { useCallback, useState } from 'react'
import { estadoCorte, sumarDias } from '../../admin/datos.js'
import { diaLocal } from '../../cierre.js'
import { formatoFechaHora, formatoPesos } from '../../formato.js'
import { contarPedidos, formatoDia, lunesDe } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'
import Confirmacion from './Confirmacion.jsx'
import FormularioDatos from './FormularioDatos.jsx'

const CAMPOS_PAGO = [{ nombre: 'comprobante', etiqueta: 'Comprobante', ayuda: 'Folio de la transferencia o del recibo firmado' }]

function Pago({ corte, pagar }) {
  const [abierto, setAbierto] = useState(false)
  if (!abierto) return <Boton onClick={() => setAbierto(true)}>Registrar pago</Boton>
  return (
    <>
      <p>Pago completo de {formatoPesos(corte.aPagarCentavos)}.</p>
      <FormularioDatos
        campos={CAMPOS_PAGO}
        textoGuardar="Confirmar pago"
        alGuardar={({ comprobante }) => pagar(corte.id, comprobante)}
        alCancelar={() => setAbierto(false)}
      />
    </>
  )
}

function Corte({ corte: c, hoy, generar, pagar }) {
  return (
    <li className="tarjeta">
      <div className="fila">
        <h2>{c.restaurante.nombre}</h2>
        <span className="estado">{estadoCorte(c, hoy)}</span>
      </div>
      <dl className="montos">
        <dt>Ventas entregadas ({contarPedidos(c.entregados.pedidos)})</dt>
        <dd>{formatoPesos(c.entregados.montoComidaCentavos)}</dd>
        <dt>Comisión</dt>
        <dd>{formatoPesos(c.comisionCentavos)}</dd>
        <dt>Descuentos por reclamos</dt>
        <dd>{formatoPesos(c.descuentosCentavos)}</dd>
        {c.saldoAnteriorCentavos > 0 && (
          <>
            <dt>Saldo a favor anterior</dt>
            <dd>{formatoPesos(c.saldoAnteriorCentavos)}</dd>
          </>
        )}
      </dl>
      <dl className="montos montos-cierre">
        <dt>A pagar</dt>
        <dd>{formatoPesos(c.aPagarCentavos)}</dd>
        {c.saldoAFavorCentavos > 0 && (
          <>
            <dt>Saldo a favor para el siguiente</dt>
            <dd>{formatoPesos(c.saldoAFavorCentavos)}</dd>
          </>
        )}
      </dl>
      {c.enCurso.pedidos > 0 && (
        <p className="nota">{contarPedidos(c.enCurso.pedidos)} de esta semana en curso. Si se entregan después del corte, pasan al siguiente.</p>
      )}
      {c.fechaPago && <p>Pagado el {formatoFechaHora(c.fechaPago)}</p>}
      {c.estado === 'PENDIENTE' && (
        <>
          <p>Plazo de pago: {formatoDia(c.plazoPago)}</p>
          <Pago corte={c} pagar={pagar} />
        </>
      )}
      {c.razonNoGenerable && <p className="aviso aviso-alerta">{c.razonNoGenerable}</p>}
      {c.generable && (
        <Confirmacion
          textoAbrir="Generar corte"
          pregunta={`Se guardará con ${formatoPesos(c.aPagarCentavos)} a pagar. Después no se puede cambiar.`}
          textoConfirmar="Confirmar corte"
          alConfirmar={() => generar(c.restaurante.id)}
        />
      )}
    </li>
  )
}

export default function Cortes({ api }) {
  const hoy = diaLocal(new Date())
  const [semana, setSemana] = useState(() => sumarDias(lunesDe(hoy), -7)) // la última que ya terminó
  const consulta = useConsulta(useCallback(() => api.obtenerCortes(semana), [api, semana]))
  const { recargar } = consulta

  async function generar(restauranteId) {
    await api.generarCorte(restauranteId, semana)
    recargar()
  }
  async function pagar(id, comprobante) {
    await api.pagarCorte(id, comprobante)
    recargar()
  }

  return (
    <>
      <label htmlFor="dia-corte">Semana de este día</label>
      <input id="dia-corte" type="date" value={semana} onChange={(e) => e.target.value && setSemana(lunesDe(e.target.value))} />
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={() => setSemana(sumarDias(semana, -7))}>Semana anterior</button>
        <button type="button" className="boton boton-secundario" onClick={() => setSemana(sumarDias(semana, 7))}>Semana siguiente</button>
      </div>
      <p>Del {formatoDia(semana)} al {formatoDia(sumarDias(semana, 6))}</p>
      <ConConsulta consulta={consulta}>
        {(cortes) => (
          <>
            {cortes.length === 0 && <p className="vacio">No hay cortes ni pedidos por cortar en esta semana.</p>}
            <ul className="lista rejilla">
              {/* Con el estado en la key, los formularios se cierran cuando el cambio ya se ve. */}
              {cortes.map((c) => <Corte key={`${c.restaurante.id}-${c.estado}`} corte={c} hoy={hoy} generar={generar} pagar={pagar} />)}
            </ul>
          </>
        )}
      </ConConsulta>
    </>
  )
}
