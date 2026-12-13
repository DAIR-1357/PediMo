/** Menos, cantidad y más. @param nombre del producto, para los lectores de pantalla */
export default function Cantidad({ nombre, valor, maximo, alCambiar }) {
  return (
    <div className="cantidad" role="group" aria-label={`Cantidad de ${nombre}`}>
      <button type="button" className="boton boton-secundario" aria-label={`Quitar uno: ${nombre}`} onClick={() => alCambiar(valor - 1)}>−</button>
      <span aria-live="polite">{valor}</span>
      <button type="button" className="boton boton-secundario" aria-label={`Agregar uno: ${nombre}`} disabled={valor >= maximo} onClick={() => alCambiar(valor + 1)}>+</button>
    </div>
  )
}
