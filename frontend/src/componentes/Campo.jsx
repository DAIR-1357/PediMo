/**
 * Etiqueta, campo y ayuda.
 * @param children otro control con el mismo id, como un select. Sin él se pone un input con el resto de las propiedades.
 */
export default function Campo({ id, etiqueta, ayuda, children, ...resto }) {
  return (
    <div className="campo">
      <label htmlFor={id}>{etiqueta}</label>
      {children ?? <input id={id} aria-describedby={ayuda ? `${id}-ayuda` : undefined} {...resto} />}
      {ayuda && <p id={`${id}-ayuda`} className="nota">{ayuda}</p>}
    </div>
  )
}
