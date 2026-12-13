import { useId, useRef, useState } from 'react'
import { consecuencias, textoCausa } from '../../admin/cancelaciones.js'
import Aviso from '../../componentes/Aviso.jsx'
import Campo from '../../componentes/Campo.jsx'
import { esRecoger } from '../../etapas.js'
import { useAccion } from '../useAccion.js'
import Boton from './Boton.jsx'

/** @param pedido con `opciones`: qué pasa con el dinero según la causa. @param resolver (causa, motivo) => Promise */
export default function ResolverCancelacion({ pedido, resolver }) {
  const [abierto, setAbierto] = useState(false)
  const [causa, setCausa] = useState(null)
  const motivo = useRef(null)
  const id = useId()
  const { ocupado, error, ejecutar } = useAccion()
  const recoge = esRecoger(pedido)
  const opcion = pedido.opciones.find((o) => o.causa === causa)

  if (!abierto) {
    return (
      <>
        <Aviso>{recoge ? 'El negocio dice que nadie pasó por el pedido.' : 'Se canceló con los productos ya recogidos.'} Decide quién los absorbe. El cliente espera saber qué pasa con su pago.</Aviso>
        <Boton onClick={() => setAbierto(true)}>Resolver</Boton>
      </>
    )
  }

  function guardar(evento) {
    evento.preventDefault()
    ejecutar(async () => {
      if (!causa) throw new Error('Elige la causa')
      if (motivo.current.value.trim() === '') throw new Error('Escribe qué pasó')
      await resolver(causa, motivo.current.value.trim())
    })
  }

  return (
    <form className="formulario" noValidate onSubmit={guardar}>
      <h3 id={id}>¿Por qué no se entregó?</h3>
      <fieldset className="opciones-lista" aria-labelledby={id} disabled={ocupado}>
        {pedido.opciones.map((o) => (
          <label key={o.causa}>
            <input type="radio" name={`causa-${pedido.id}`} checked={causa === o.causa} onChange={() => setCausa(o.causa)} />
            <span>{textoCausa(o.causa)}</span>
          </label>
        ))}
      </fieldset>
      {opcion && (
        <Aviso role="status">{consecuencias(opcion, recoge).join(' ')} Después no se puede cambiar.</Aviso>
      )}
      {recoge && causa === 'SIN_RESPONSABLE' && <p className="nota">Si fue culpa del negocio, por ejemplo si cerró antes, regístrale después un reclamo para descontárselo.</p>}
      <Campo id={`motivo-${pedido.id}`} etiqueta="Qué pasó">
        <textarea id={`motivo-${pedido.id}`} ref={motivo} rows={2} maxLength={300} disabled={ocupado} placeholder="Hablé con los dos: el cliente no contestó." />
      </Campo>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={() => setAbierto(false)}>Volver</button>
        <Boton tipo="submit" disabled={ocupado}>Confirmar causa</Boton>
      </div>
    </form>
  )
}
