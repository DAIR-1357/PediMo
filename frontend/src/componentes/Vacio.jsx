import Icono from './Icono.jsx'

/** Lista sin elementos: qué pasa y qué se puede hacer. */
export default function Vacio({ icono, children }) {
  return (
    <div className="vacio">
      <Icono nombre={icono} />
      <p>{children}</p>
    </div>
  )
}
