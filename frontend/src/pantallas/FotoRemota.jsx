import { useEffect, useState } from 'react'
import { urlDeImagen } from '../fotos.js'

/**
 * Foto guardada en el servidor. Pide la sesión, así que no se puede poner su dirección directamente en <img>.
 * @param foto { id, tipo }; usar con key={foto.id}
 * @param obtener recibe la foto y devuelve el JPEG en base64. Debe ser estable.
 */
export default function FotoRemota({ foto: { id, tipo }, etiqueta, obtener }) {
  const [vez, setVez] = useState(0)
  const [resultado, setResultado] = useState({})

  useEffect(() => {
    let vigente = true
    obtener({ id, tipo }).then(
      (imagen) => vigente && setResultado({ imagen }),
      (e) => vigente && setResultado({ error: e.message }),
    )
    return () => {
      vigente = false
    }
  }, [obtener, id, tipo, vez])

  function reintentar() {
    setResultado({})
    setVez(vez + 1)
  }

  return (
    <figure className="campo">
      <figcaption className="etiqueta">{etiqueta}</figcaption>
      {resultado.imagen && <img className="foto" src={urlDeImagen(resultado.imagen)} alt={etiqueta} />}
      {resultado.error && (
        <>
          <p className="texto-error" role="alert">{resultado.error}</p>
          <button type="button" className="boton boton-secundario" onClick={reintentar}>Reintentar</button>
        </>
      )}
      {!resultado.imagen && !resultado.error && <p className="nota">Cargando foto…</p>}
    </figure>
  )
}
