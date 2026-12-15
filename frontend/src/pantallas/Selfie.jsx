import { useState } from 'react'
import { prepararSelfie } from '../repartidor/documentos.js'
import { nuevoIdRegistro } from '../restaurante/registro.js'
import CampoFoto from './CampoFoto.jsx'
import { useAccion } from './useAccion.js'

/**
 * Selfie que pide Pedimo cada cierto tiempo para activarse. La compara una persona con su foto de perfil.
 * @param rechazada no aceptamos la última: no toma pedidos hasta que se apruebe esta
 */
export default function Selfie({ rechazada, bloqueado, enviar, alEnviar }) {
  const [idRegistro] = useState(nuevoIdRegistro) // el mismo si se reintenta
  const [imagen, setImagen] = useState()
  const { ocupado, error, ejecutar } = useAccion()

  return (
    <div className="formulario" role="group" aria-label="Selfie">
      <p>
        <strong>{rechazada ? 'No aceptamos tu última selfie. Manda otra.' : 'Tómate una selfie para activarte.'}</strong>{' '}
        Quítate el casco y los lentes. {rechazada ? 'Te avisamos cuando puedas tomar pedidos.' : 'Así confirmamos que eres tú.'}
      </p>
      <CampoFoto id="selfie" etiqueta="Tu selfie" frontal imagen={imagen} alCambiar={setImagen} />
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button
        type="button"
        className="boton"
        disabled={ocupado || bloqueado}
        onClick={() => ejecutar(async () => {
          await enviar(prepararSelfie({ imagen, idRegistro }))
          alEnviar()
        })}
      >
        {ocupado ? 'Enviando…' : 'Enviar selfie'}
      </button>
    </div>
  )
}
