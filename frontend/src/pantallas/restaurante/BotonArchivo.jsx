import Aviso from '../../componentes/Aviso.jsx'
import { abrirArchivo } from '../../restaurante/descargas.js'
import { useAccion } from '../useAccion.js'

/** Baja o imprime un archivo. @param pedir devuelve su ruta; si lanza, se muestra el mensaje */
export default function BotonArchivo({ pedir, children }) {
  const { ocupado, error, ejecutar } = useAccion()
  return (
    <>
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={() => ejecutar(() => abrirArchivo(pedir))}>
        {ocupado ? 'Preparando…' : children}
      </button>
    </>
  )
}
