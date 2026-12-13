import { useState } from 'react'
import Campo from '../componentes/Campo.jsx'

/** Contraseña nueva, dos veces. Se lee con las referencias: no pasa por el estado de React. */
export default function CamposContrasena({ contrasena, repetida }) {
  const [visible, setVisible] = useState(false)
  const comunes = { type: visible ? 'text' : 'password', autoComplete: 'new-password', autoCapitalize: 'none' }
  return (
    <>
      <Campo id="contrasena" etiqueta="Contraseña" ayuda="Al menos 8 caracteres" ref={contrasena} {...comunes} />
      <Campo id="repetida" etiqueta="Repite la contraseña" ref={repetida} {...comunes} />
      <button type="button" className="boton boton-secundario" aria-pressed={visible} onClick={() => setVisible(!visible)}>
        {visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
      </button>
    </>
  )
}
