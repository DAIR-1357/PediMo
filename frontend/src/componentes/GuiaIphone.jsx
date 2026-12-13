import { useState } from 'react'
import { cerrarGuia, guiaCerrada, puedeAgregarseEnIphone } from '../instalar.js'

/** Cómo poner Pedimo en la pantalla de inicio. Solo en iPhone y iPad, hasta que se cierre. */
export default function GuiaIphone() {
  const [visible, setVisible] = useState(() => puedeAgregarseEnIphone() && !guiaCerrada())
  if (!visible) return null

  function cerrar() {
    cerrarGuia()
    setVisible(false)
  }

  return (
    <section className="tarjeta" aria-labelledby="titulo-guia">
      <h2 id="titulo-guia">Pon Pedimo en tu pantalla de inicio</h2>
      <ol className="pasos-guia">
        <li>Toca <strong>Compartir</strong>, el cuadro con una flecha hacia arriba.</li>
        <li>Elige <strong>Agregar a inicio</strong>.</li>
        <li>Toca <strong>Agregar</strong>.</li>
      </ol>
      <p className="nota">¿No ves esa opción? Abre esta página en Safari. La primera vez que abras Pedimo desde el icono, vuelve a entrar a tu cuenta.</p>
      <button type="button" className="boton boton-secundario" onClick={cerrar}>No mostrar otra vez</button>
    </section>
  )
}
