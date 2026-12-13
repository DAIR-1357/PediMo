import { Simbolo } from './Marca.jsx'

/**
 * Barra superior.
 * @param children el menú de la cuenta o el botón para salir
 * @param conexion un EstadoConexion, que va debajo del título
 */
export default function Encabezado({ titulo, conexion, children }) {
  return (
    <header className="cabecera">
      <div className="encabezado">
        <Simbolo />
        <h1>{titulo}</h1>
        {children}
      </div>
      {conexion}
    </header>
  )
}
