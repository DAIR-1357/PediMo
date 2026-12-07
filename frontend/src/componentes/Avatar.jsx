/** Círculo con la inicial, junto al nombre. La pinta el CSS para que no se lea dos veces ni cambie el texto del botón. */
export default function Avatar({ nombre }) {
  const [inicial = ''] = nombre.trim() // por carácter completo, no por unidad UTF-16
  return <span className="avatar" data-inicial={inicial.toUpperCase()} aria-hidden="true" />
}
