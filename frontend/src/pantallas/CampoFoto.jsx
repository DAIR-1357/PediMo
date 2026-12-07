import { prepararFoto, urlDeImagen } from '../fotos.js'
import { useAccion } from './useAccion.js'

/**
 * Tomar o elegir una foto, con vista previa.
 * @param imagen JPEG en base64, o undefined
 * @param frontal abre la cámara de enfrente, para el rostro
 */
export default function CampoFoto({ id, etiqueta, imagen, alCambiar, frontal = false }) {
  const { ocupado, error, ejecutar } = useAccion()

  function elegir(evento) {
    const archivo = evento.target.files[0]
    evento.target.value = '' // para poder elegir otra vez la misma
    if (archivo) ejecutar(async () => alCambiar(await prepararFoto(archivo)))
  }

  return (
    <div className="campo">
      <span id={`${id}-etiqueta`} className="etiqueta">{etiqueta}</span>
      {imagen && <img className="foto" src={urlDeImagen(imagen)} alt={`Vista previa: ${etiqueta}`} />}
      <label className="boton boton-secundario boton-foto">
        <span id={`${id}-accion`}>{ocupado ? 'Preparando…' : imagen ? 'Cambiar foto' : 'Agregar foto'}</span>
        <input
          id={id}
          type="file"
          accept="image/*"
          capture={frontal ? 'user' : undefined}
          disabled={ocupado}
          aria-labelledby={`${id}-etiqueta ${id}-accion`}
          onChange={elegir}
        />
      </label>
      {error && <p className="texto-error" role="alert">{error}</p>}
    </div>
  )
}
