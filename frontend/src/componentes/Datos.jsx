/** Lista de datos. @param filas [[etiqueta, valor]]; las que no tienen valor se omiten. */
export default function Datos({ filas }) {
  return (
    <dl className="datos">
      {filas.filter(([, valor]) => valor).map(([etiqueta, valor]) => (
        <div key={etiqueta}>
          <dt>{etiqueta}</dt>
          <dd>{valor}</dd>
        </div>
      ))}
    </dl>
  )
}
