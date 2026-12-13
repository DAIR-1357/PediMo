/**
 * Barras horizontales de una sola serie. El valor va escrito junto a cada una: no depende de la barra para leerse.
 * @param filas [{ id, texto, valor, leyenda }] valor: entero no negativo
 */
export default function Barras({ etiqueta, filas }) {
  const maximo = Math.max(1, ...filas.map((f) => f.valor))
  return (
    <ul className="barras" aria-label={etiqueta}>
      {filas.map(({ id, texto, valor, leyenda }) => (
        <li key={id}>
          <span className="barras-texto">{texto}</span>
          <span className="barras-pista" aria-hidden="true"><span style={{ width: `${(valor / maximo) * 100}%` }} /></span>
          <span className="barras-valor">{leyenda}</span>
        </li>
      ))}
    </ul>
  )
}
