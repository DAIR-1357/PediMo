import { useEffect, useRef } from 'react'
import Icono from './Icono.jsx'

/**
 * Secciones de una aplicación: abajo en el teléfono y al lado en escritorio.
 * @param secciones [[pantalla, texto]]; el icono es el de la pantalla
 * @param base inicio de la ruta, como "#/admin/"
 * @param arriba en el teléfono va bajo el encabezado, en una fila que se desliza (administrador)
 */
export default function Navegacion({ secciones, base, activa, arriba = false }) {
  const barra = useRef(null)

  // En la fila que se desliza, la sección activa queda a la vista. Donde caben todas no hace nada.
  useEffect(() => {
    const enlace = barra.current.querySelector('[aria-current]')
    if (enlace) barra.current.scrollLeft = enlace.offsetLeft - (barra.current.clientWidth - enlace.offsetWidth) / 2
  }, [activa])

  return (
    <nav ref={barra} className={arriba ? 'navegacion navegacion-arriba' : 'navegacion'} aria-label="Principal">
      {secciones.map(([pantalla, texto]) => (
        <a key={pantalla} href={`${base}${pantalla}`} aria-current={pantalla === activa ? 'page' : undefined}>
          <Icono nombre={pantalla} />
          <span>{texto}</span>
        </a>
      ))}
    </nav>
  )
}
