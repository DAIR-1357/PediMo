import { useRef, useState } from 'react'
import { enviarPago, leerPagoSinRespuesta } from '../../admin/entregas.js'
import { centavosAPesos, pesosACentavos } from '../../admin/montos.js'
import Aviso from '../../componentes/Aviso.jsx'
import Campo from '../../componentes/Campo.jsx'
import { formatoPesos } from '../../formato.js'
import { nuevoIdRegistro } from '../../restaurante/registro.js'
import { useAccion } from '../useAccion.js'
import Boton from './Boton.jsx'

/** Registra una transferencia de Pedimo al repartidor. Cada formulario abierto tiene su propio idRegistro. */
export default function FormularioPago({ api, repartidorId, debeCentavos, porPagarCentavos, alRegistrar }) {
  const [idRegistro, setIdRegistro] = useState(null) // null: formulario cerrado
  const [sinRespuesta, setSinRespuesta] = useState(() => leerPagoSinRespuesta(repartidorId))
  const [guardado, setGuardado] = useState(null)
  const monto = useRef(null)
  const comprobante = useRef(null)
  const { ocupado, error, ejecutar } = useAccion()

  async function enviar(envio) {
    try {
      const pago = await enviarPago(api, repartidorId, envio)
      setIdRegistro(null)
      setGuardado(pago)
    } finally {
      setSinRespuesta(leerPagoSinRespuesta(repartidorId))
    }
    alRegistrar()
  }

  function guardar(evento) {
    evento.preventDefault()
    ejecutar(async () => {
      const montoCentavos = pesosACentavos(monto.current.value, 'el monto')
      const folio = comprobante.current.value.trim()
      if (folio === '') throw new Error('Falta el comprobante')
      await enviar({ idRegistro, montoCentavos, comprobante: folio })
    })
  }

  if (sinRespuesta) {
    return (
      <div className="formulario" role="group" aria-label="Pago sin respuesta">
        <Aviso role="status">
          No sabemos si se guardó el pago de {formatoPesos(sinRespuesta.montoCentavos)}. Repite el mismo envío: no se cuenta dos veces.
        </Aviso>
        {error && <p className="texto-error" role="alert">{error}</p>}
        <Boton disabled={ocupado} onClick={() => ejecutar(() => enviar(sinRespuesta))}>Repetir el mismo envío</Boton>
      </div>
    )
  }
  if (idRegistro === null) {
    return (
      <>
        {guardado && <p role="status">Pago de {formatoPesos(guardado.montoCentavos)} registrado.</p>}
        {error && <p className="texto-error" role="alert">{error}</p>}
        {debeCentavos > 0 && <Boton onClick={() => { setGuardado(null); setIdRegistro(nuevoIdRegistro()) }}>Registrar pago</Boton>}
      </>
    )
  }
  return (
    <form className="formulario" noValidate onSubmit={guardar}>
      <p>Haz la transferencia antes de registrarla. Máximo {formatoPesos(debeCentavos)}.</p>
      <Campo id="monto-pago" etiqueta="Monto pagado ($)">
        <input id="monto-pago" ref={monto} inputMode="decimal" autoComplete="off" defaultValue={centavosAPesos(porPagarCentavos || debeCentavos)} />
      </Campo>
      <Campo id="comprobante-pago" etiqueta="Comprobante">
        <input id="comprobante-pago" ref={comprobante} autoComplete="off" maxLength={200} placeholder="Folio de la transferencia o del recibo firmado" />
      </Campo>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={() => setIdRegistro(null)}>Volver</button>
        <Boton tipo="submit" disabled={ocupado}>Guardar pago</Boton>
      </div>
    </form>
  )
}
