/** "★ 4.7 (12)" */
export default function Calificacion({ promedio, cantidad }) {
  return (
    <p className="calificacion">
      <span aria-hidden="true">★ {promedio.toFixed(1)} ({cantidad})</span>
      <span className="solo-lector">Calificación {promedio.toFixed(1)} de 5, de {cantidad} clientes</span>
    </p>
  )
}
