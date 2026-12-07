import { useState } from 'react'
import FormularioMotivo from '../FormularioMotivo.jsx'

/** Último recurso si al cliente no le llega el mensaje. Cada consulta queda registrada con su motivo. */
export default function VerClave({ consultar }) {
  const [clave, setClave] = useState(null)

  async function ver(motivo) {
    if (motivo.trim() === '') throw new Error('Escribe el motivo')
    setClave(await consultar(motivo))
  }

  if (clave === null) {
    return (
      <FormularioMotivo
        textoAbrir="Ver clave para dictarla"
        pregunta="¿Por qué necesitas ver la clave? Queda registrado"
        textoConfirmar="Ver clave"
        alConfirmar={ver}
      />
    )
  }
  return (
    <div role="status">
      <p className="clave">{clave}</p>
      <p className="nota">Llama al cliente y díctasela solo a él.</p>
      <button type="button" className="boton boton-secundario" onClick={() => setClave(null)}>Ocultar clave</button>
    </div>
  )
}
