/** Que se lo lleven o pasar por él. @param valor 'ENVIO' o 'RECOGER' */
export default function ComoRecibir({ valor, alCambiar, disabled }) {
  return (
    <section className="tarjeta" aria-labelledby="titulo-tipo">
      <h2 id="titulo-tipo">¿Cómo lo quieres?</h2>
      <fieldset className="opciones-lista" aria-labelledby="titulo-tipo" disabled={disabled}>
        <label>
          <input type="radio" name="tipo-entrega" checked={valor === 'ENVIO'} onChange={() => alCambiar('ENVIO')} />
          <span>A domicilio</span>
        </label>
        <label>
          <input type="radio" name="tipo-entrega" checked={valor === 'RECOGER'} onChange={() => alCambiar('RECOGER')} />
          <span>Paso por él al local. Sin costo de envío</span>
        </label>
      </fieldset>
    </section>
  )
}
