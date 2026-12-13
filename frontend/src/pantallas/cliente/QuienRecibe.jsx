import Campo from '../../componentes/Campo.jsx'

const SIN_DATOS = { nombre: '', telefono: '' }

/** Solo con tarjeta: quien recibe no paga nada. @param valor { nombre, telefono } de la otra persona, o null: lo recibe el cliente */
export default function QuienRecibe({ valor, alCambiar, disabled }) {
  return (
    <section className="tarjeta" aria-labelledby="titulo-recibe">
      <h2 id="titulo-recibe">¿Quién lo recibe?</h2>
      <fieldset className="opciones-lista" aria-labelledby="titulo-recibe" disabled={disabled}>
        <label>
          <input type="radio" name="recibe" checked={valor === null} onChange={() => alCambiar(null)} />
          <span>Yo</span>
        </label>
        <label>
          <input type="radio" name="recibe" checked={valor !== null} onChange={() => alCambiar(SIN_DATOS)} />
          <span>Otra persona</span>
        </label>
      </fieldset>
      {valor !== null && (
        <>
          <Campo
            id="nombre-recibe" etiqueta="Nombre de quien lo recibe" maxLength={80} autoComplete="off" disabled={disabled}
            value={valor.nombre} onChange={(e) => alCambiar({ ...valor, nombre: e.target.value })}
          />
          <Campo
            id="telefono-recibe" etiqueta="Su teléfono" type="tel" inputMode="tel" maxLength={20} autoComplete="off" disabled={disabled}
            ayuda="Lo verá el repartidor para entregarle. Avísale que nos lo diste."
            value={valor.telefono} onChange={(e) => alCambiar({ ...valor, telefono: e.target.value })}
          />
          <p className="nota">Compártele tu clave de entrega, porque el repartidor se la va a pedir. La verás en tu pedido.</p>
        </>
      )}
    </section>
  )
}
