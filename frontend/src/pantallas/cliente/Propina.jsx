import { OTRA, PROPINAS } from '../../cliente/propina.js'
import Campo from '../../componentes/Campo.jsx'
import { formatoPesos } from '../../formato.js'

/** @param valor { opcion, texto }. @param error se muestra cuando ya escribió algo que no sirve */
export default function Propina({ valor, alCambiar, error, disabled }) {
  const elegir = (opcion) => alCambiar({ ...valor, opcion })
  return (
    <section className="tarjeta" aria-labelledby="titulo-propina">
      <h2 id="titulo-propina">¿Quieres dejar propina?</h2>
      <p className="nota">Es completa para tu repartidor.</p>
      <fieldset className="opciones-lista" aria-labelledby="titulo-propina" disabled={disabled}>
        {PROPINAS.map((centavos) => (
          <label key={centavos}>
            <input type="radio" name="propina" checked={valor.opcion === centavos} onChange={() => elegir(centavos)} />
            <span>{centavos === 0 ? 'Sin propina' : formatoPesos(centavos)}</span>
          </label>
        ))}
        <label>
          <input type="radio" name="propina" checked={valor.opcion === OTRA} onChange={() => elegir(OTRA)} />
          <span>Otra cantidad</span>
        </label>
      </fieldset>
      {valor.opcion === OTRA && (
        <Campo
          id="otra-propina" etiqueta="Propina ($)" inputMode="decimal" autoComplete="off" maxLength={7} disabled={disabled}
          value={valor.texto} onChange={(e) => alCambiar({ ...valor, texto: e.target.value })}
        />
      )}
      {error && valor.texto.trim() !== '' && <p className="texto-error" role="alert">{error}</p>}
    </section>
  )
}
