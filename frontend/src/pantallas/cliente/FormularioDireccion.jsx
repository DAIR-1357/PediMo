import { useState } from 'react'
import Aviso from '../../componentes/Aviso.jsx'
import Campo from '../../componentes/Campo.jsx'
import Mapa from '../Mapa.jsx'
import { useAccion } from '../useAccion.js'

/**
 * Alta o edición de una dirección.
 * @param direccion la que se edita; sin ella es nueva
 * @param guardar recibe { etiqueta, direccion, referencias, ubicacion }
 * @param alCancelar sin él no hay botón para volver
 */
export default function FormularioDireccion({ direccion: d, guardar, alCancelar }) {
  const [ubicacion, setUbicacion] = useState(d?.ubicacion ?? null)
  const { ocupado, error, ejecutar } = useAccion()
  const titulo = d ? `Editar ${d.etiqueta}` : 'Nueva dirección'

  function alEnviar(evento) {
    evento.preventDefault()
    const v = Object.fromEntries([...new FormData(evento.currentTarget)].map(([campo, texto]) => [campo, texto.trim()]))
    ejecutar(async () => {
      if (v.etiqueta === '') throw new Error('Escribe un nombre para la dirección, por ejemplo Casa')
      if (v.direccion === '') throw new Error('Escribe la calle, el número y la colonia')
      if (ubicacion === null) throw new Error('Marca en el mapa dónde entregamos')
      await guardar({ ...v, ubicacion })
    })
  }

  return (
    <form className="tarjeta" aria-label={titulo} onSubmit={alEnviar} noValidate>
      <h2>{titulo}</h2>
      <Campo id="etiqueta" name="etiqueta" etiqueta="Nombre" ayuda="Casa, trabajo…" maxLength={30} autoComplete="off" defaultValue={d?.etiqueta ?? 'Casa'} />
      <Campo id="direccion" name="direccion" etiqueta="Dirección" ayuda="Calle, número y colonia" maxLength={200} autoComplete="street-address" defaultValue={d?.direccion} />
      <Campo id="referencias" name="referencias" etiqueta="Referencias (opcional)" ayuda="Portón azul, frente a la cancha…" maxLength={200} autoComplete="off" defaultValue={d?.referencias ?? ''} />
      <Mapa de="entrega" inicial={ubicacion} alMarcar={setUbicacion} />
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar dirección'}</button>
      {alCancelar && <button type="button" className="boton boton-secundario" onClick={alCancelar}>Volver</button>}
    </form>
  )
}
