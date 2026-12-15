import { useState } from 'react'
import Aviso from '../../componentes/Aviso.jsx'
import Opciones from '../../componentes/Opciones.jsx'
import { formatoHora } from '../../formato.js'
import FormularioMotivo from '../FormularioMotivo.jsx'
import { useAccion } from '../useAccion.js'

const MINUTOS = [5, 10, 15, 20, 30, 45, 60] // los que acepta el servidor

/** Solo se puede quitar algo si el cliente lo permitió y queda qué mandar. */
function Agotados({ productos, quitar, setQuitar }) {
  const [abierto, setAbierto] = useState(false)
  if (!abierto) return <button type="button" className="boton boton-secundario" onClick={() => setAbierto(true)}>Se agotó algo</button>
  return (
    <fieldset className="opciones-lista">
      <legend>Marca lo que se agotó. El cliente pidió que mandes lo demás.</legend>
      {productos.map((p) => (
        <label key={p.id}>
          <input type="checkbox" checked={quitar.includes(p.id)} onChange={(e) => setQuitar(e.target.checked ? [...quitar, p.id] : quitar.filter((id) => id !== p.id))} />
          <span>{p.cantidad} × {p.nombre} <Opciones opciones={p.opciones} /></span>
        </label>
      ))}
      <p className="nota">No lo cobras ni pagas comisión por eso. Desactívalo también en Menú para que nadie más lo pida.</p>
    </fieldset>
  )
}

/** Aceptar con el tiempo de preparación, o rechazar con motivo, un pedido de la app. El programado ya tiene su hora. */
export default function ResponderPedido({ aceptar, rechazar, pedido }) {
  const { programadoPara, productos, quitarAgotados } = pedido
  const [minutos, setMinutos] = useState(20)
  const [quitar, setQuitar] = useState([])
  const nadaQueMandar = quitar.length === productos.length
  const sin = quitar.length === 0 ? '' : ' sin lo agotado'
  const { ocupado, error, ejecutar } = useAccion()
  return (
    <section className="tarjeta" aria-label="Responder el pedido">
      {programadoPara === null && <fieldset className="opciones-chicas">
        <legend>¿En cuánto tiempo estará listo?</legend>
        {MINUTOS.map((m) => (
          <label key={m}>
            <input type="radio" name="minutos" value={m} checked={minutos === m} onChange={() => setMinutos(m)} />
            <span>{m} min</span>
          </label>
        ))}
      </fieldset>}
      {quitarAgotados
        ? <Agotados productos={productos} quitar={quitar} setQuitar={setQuitar} />
        : productos.length > 1 && <p className="nota">Si algo se agotó, rechaza el pedido: el cliente no quiso recibirlo incompleto.</p>}
      {nadaQueMandar && <Aviso>No queda nada que mandar: rechaza el pedido.</Aviso>}
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <button type="button" className="boton" disabled={ocupado || nadaQueMandar} onClick={() => ejecutar(() => aceptar(programadoPara ? undefined : minutos, quitar))}>
        {ocupado ? 'Aceptando…' : programadoPara ? `Aceptar${sin} para las ${formatoHora(programadoPara)}` : `Aceptar${sin}, listo en ${minutos} min`}
      </button>
      <FormularioMotivo
        textoAbrir="Rechazar pedido"
        pregunta="¿Por qué no puedes aceptarlo? El cliente verá este motivo."
        textoConfirmar="Confirmar rechazo"
        alConfirmar={rechazar}
      />
    </section>
  )
}
