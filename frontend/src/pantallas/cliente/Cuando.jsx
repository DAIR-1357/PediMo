import Campo from '../../componentes/Campo.jsx'
import { formatoHora } from '../../formato.js'

/**
 * Lo antes posible o a una hora de hoy.
 * @param horas las que ofrece el servidor (ISO)
 * @param impedimento por qué no se puede ahora mismo, y solo programar; null si se puede
 * @param valor hora elegida, o null: lo antes posible
 */
export default function Cuando({ horas, impedimento, valor, alCambiar, disabled }) {
  return (
    <section className="tarjeta" aria-labelledby="titulo-cuando">
      <h2 id="titulo-cuando">¿Cuándo lo quieres?</h2>
      <fieldset className="opciones-lista" aria-labelledby="titulo-cuando" disabled={disabled}>
        <label>
          <input type="radio" name="cuando" checked={valor === null} disabled={impedimento !== null} onChange={() => alCambiar(null)} />
          <span>Lo antes posible{impedimento && `. ${impedimento}`}</span>
        </label>
        <label>
          <input type="radio" name="cuando" checked={valor !== null} onChange={() => alCambiar(horas[0])} />
          <span>Más tarde, hoy</span>
        </label>
      </fieldset>
      {valor !== null && (
        <>
          <Campo id="hora-entrega" etiqueta="Hora de entrega">
            <select id="hora-entrega" value={valor} disabled={disabled} onChange={(e) => alCambiar(e.target.value)}>
              {horas.map((h) => <option key={h} value={h}>{formatoHora(h)}</option>)}
            </select>
          </Campo>
          <p className="nota">Es una hora aproximada. Puedes cancelar gratis hasta 45 minutos antes.</p>
        </>
      )}
    </section>
  )
}
