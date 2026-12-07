import { Simbolo } from './Marca.jsx'

/** Barra superior. children: el menú de la cuenta o el botón para salir. */
export default function Encabezado({ titulo, children }) {
  return (
    <header className="encabezado">
      <Simbolo />
      <h1>{titulo}</h1>
      {children}
    </header>
  )
}
