/** Qué hace el negocio si algo del pedido se agotó. @param valor true: quitarlo y mandar lo demás */
export default function SiSeAgota({ valor, alCambiar, conTarjeta, disabled }) {
  return (
    <section className="tarjeta" aria-labelledby="titulo-agota">
      <h2 id="titulo-agota">¿Y si algo se agotó?</h2>
      <fieldset className="opciones-lista" aria-labelledby="titulo-agota" disabled={disabled}>
        <label>
          <input type="radio" name="agotado" checked={!valor} onChange={() => alCambiar(false)} />
          <span>Cancelen el pedido</span>
        </label>
        <label>
          <input type="radio" name="agotado" checked={valor} onChange={() => alCambiar(true)} />
          <span>Quítenlo y manden lo demás</span>
        </label>
      </fieldset>
      {valor && <p className="nota">{conTarjeta ? 'Te devolvemos lo que quiten. El envío no cambia.' : 'No pagas lo que quiten. El envío no cambia.'}</p>}
    </section>
  )
}
