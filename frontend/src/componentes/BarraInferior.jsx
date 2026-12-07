import Icono from './Icono.jsx'

/**
 * Pestañas de una aplicación.
 * @param pestanas [[pantalla, texto]]; el icono es el de la pantalla
 * @param base inicio de la ruta, como "#/admin/"
 */
export default function BarraInferior({ pestanas, base, activa, clase = '' }) {
  return (
    <nav className={`pestanas ${clase}`.trim()} aria-label="Principal">
      {pestanas.map(([pantalla, texto]) => (
        <a key={pantalla} href={`${base}${pantalla}`} aria-current={pantalla === activa ? 'page' : undefined}>
          <Icono nombre={pantalla} />
          <span>{texto}</span>
        </a>
      ))}
    </nav>
  )
}
