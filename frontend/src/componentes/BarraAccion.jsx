/** Acción principal de la pantalla, siempre a la vista. Va al final de main, o al final de un formulario que lo ocupa todo. */
export default function BarraAccion({ children }) {
  return <div className="barra-accion">{children}</div>
}
