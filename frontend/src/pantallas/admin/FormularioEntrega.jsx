import { useRef, useState } from 'react'
import { enviarEntrega, leerEntregaSinRespuesta } from '../../admin/entregas.js'
import { pesosACentavos } from '../../admin/montos.js'
import Aviso from '../../componentes/Aviso.jsx'
import { formatoPesos } from '../../formato.js'
import { nuevoIdRegistro } from '../../restaurante/registro.js'
import { useAccion } from '../useAccion.js'
import Boton from './Boton.jsx'

function FormularioMonto({ enviar, alCancelar }) {
  const campo = useRef(null)
  const { ocupado, error, ejecutar } = useAccion()

  function guardar(evento) {
    evento.preventDefault()
    ejecutar(() => enviar(pesosACentavos(campo.current.value, 'el monto')))
  }

  return (
    <form className="formulario" noValidate onSubmit={guardar}>
      <label htmlFor="monto-entrega">Monto entregado ($)</label>
      <input id="monto-entrega" ref={campo} inputMode="decimal" autoComplete="off" autoFocus aria-invalid={error !== null} />
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={alCancelar}>Volver</button>
        <Boton tipo="submit" disabled={ocupado}>Guardar entrega</Boton>
      </div>
    </form>
  )
}

/** No se sabe si el servidor guardó el envío: lo único que se puede hacer es repetirlo igual. */
function EntregaSinRespuesta({ montoCentavos, repetir }) {
  const { ocupado, error, ejecutar } = useAccion()
  return (
    <div className="formulario" role="group" aria-label="Entrega sin respuesta">
      <Aviso role="status">
        No sabemos si se guardó la entrega de {formatoPesos(montoCentavos)}. Repite el mismo envío: no se cuenta dos veces.
      </Aviso>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <Boton disabled={ocupado} onClick={() => ejecutar(repetir)}>Repetir el mismo envío</Boton>
    </div>
  )
}

/** Registra el efectivo que entrega un repartidor. Cada formulario abierto tiene su propio idRegistro. */
export default function FormularioEntrega({ api, repartidorId, pendienteCentavos, alRegistrar }) {
  const [idRegistro, setIdRegistro] = useState(null) // null: formulario cerrado
  const [sinRespuesta, setSinRespuesta] = useState(() => leerEntregaSinRespuesta(repartidorId))
  const [resultado, setResultado] = useState(null)

  async function enviar(envio) {
    try {
      const entrega = await enviarEntrega(api, repartidorId, envio)
      setIdRegistro(null)
      setResultado(<p role="status">Entrega de {formatoPesos(entrega.montoEntregadoCentavos)} registrada.</p>)
    } finally {
      setSinRespuesta(leerEntregaSinRespuesta(repartidorId))
    }
    alRegistrar()
  }

  async function repetir() {
    try {
      await enviar(sinRespuesta)
    } catch (e) {
      if (e.tipo !== 'PETICION') throw e
      // El servidor la rechazó, así que no estaba guardada: se puede empezar otra.
      setIdRegistro(null)
      setResultado(<p className="texto-error" role="alert">No se guardó la entrega. {e.message}</p>)
      alRegistrar()
    }
  }

  function abrir() {
    setResultado(null)
    setIdRegistro(nuevoIdRegistro())
  }

  if (sinRespuesta) return <EntregaSinRespuesta montoCentavos={sinRespuesta.montoCentavos} repetir={repetir} />
  if (idRegistro !== null) {
    return <FormularioMonto enviar={(montoCentavos) => enviar({ idRegistro, montoCentavos })} alCancelar={() => setIdRegistro(null)} />
  }
  return (
    <>
      {resultado}
      {pendienteCentavos > 0 && <Boton onClick={abrir}>Registrar entrega</Boton>}
    </>
  )
}
