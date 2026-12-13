import { useEffect, useId, useRef, useState } from 'react'
import Avatar from './Avatar.jsx'
import Icono from './Icono.jsx'
import Identidad from './Identidad.jsx'

/**
 * Nombre de quien usa la app. Al tocarlo muestra su resumen, los enlaces a su perfil y a soporte, y cómo salir.
 * @param rutaSoporte null: no se muestra
 * @param children avisos antes de cerrar la sesión
 */
export default function MenuCuenta({ nombre, resumen, rutaPerfil, rutaSoporte, alSalir, children }) {
  const [abierto, setAbierto] = useState(false)
  const contenedor = useRef(null)
  const boton = useRef(null)
  const idPanel = useId()

  useEffect(() => {
    if (!abierto) return
    const cerrar = () => setAbierto(false)
    const alTocar = (e) => !contenedor.current.contains(e.target) && cerrar()
    const alTeclear = (e) => {
      if (e.key !== 'Escape') return
      cerrar()
      boton.current.focus()
    }
    document.addEventListener('pointerdown', alTocar)
    document.addEventListener('focusin', alTocar) // al salir con el tabulador
    document.addEventListener('keydown', alTeclear)
    window.addEventListener('hashchange', cerrar)
    return () => {
      document.removeEventListener('pointerdown', alTocar)
      document.removeEventListener('focusin', alTocar)
      document.removeEventListener('keydown', alTeclear)
      window.removeEventListener('hashchange', cerrar)
    }
  }, [abierto])

  return (
    <div ref={contenedor} className="menu-cuenta">
      <button
        ref={boton}
        type="button"
        className="boton-cuenta"
        aria-expanded={abierto}
        aria-controls={abierto ? idPanel : undefined}
        onClick={() => setAbierto(!abierto)}
      >
        <Avatar nombre={nombre} />
        <span className="boton-cuenta-nombre">{nombre}</span>
        <Icono nombre="abajo" />
      </button>
      {abierto && (
        <div id={idPanel} className="panel-cuenta" role="group" aria-label="Cuenta">
          <Identidad nombre={nombre} resumen={resumen} />
          {children}
          <div className="opciones-cuenta">
            <a href={rutaPerfil} onClick={() => setAbierto(false)}><Icono nombre="perfil" />Mi perfil</a>
            {rutaSoporte && <a href={rutaSoporte} onClick={() => setAbierto(false)}><Icono nombre="soporte" />Ayuda y soporte</a>}
            <button type="button" onClick={alSalir}><Icono nombre="salir" />Cerrar sesión</button>
          </div>
        </div>
      )}
    </div>
  )
}
