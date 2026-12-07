import { useState } from 'react'
import { esDocumento, etiquetaFoto } from '../../solicitud.js'
import FotoRemota from '../FotoRemota.jsx'

/** Se descargan solo al pedirlas: cada consulta de un documento queda registrada en el servidor. */
function Grupo({ nombre, fotos, obtener }) {
  const [abierto, setAbierto] = useState(false)
  if (fotos.length === 0) return null
  return (
    <>
      <button type="button" className="boton boton-secundario" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
        {abierto ? `Ocultar ${nombre}` : `Ver ${nombre} (${fotos.length})`}
      </button>
      {abierto && (
        <div className="fotos">
          {fotos.map((f) => <FotoRemota key={f.id} foto={f} etiqueta={etiquetaFoto(f.tipo)} obtener={obtener} />)}
        </div>
      )}
    </>
  )
}

/** @param fotos [{ id, tipo }] de una solicitud, un repartidor o un negocio */
export default function Fotos({ fotos, api }) {
  return (
    <>
      <Grupo nombre="documentos" fotos={fotos.filter(esDocumento)} obtener={api.obtenerFoto} />
      <Grupo nombre="fotos" fotos={fotos.filter((f) => !esDocumento(f))} obtener={api.obtenerFoto} />
    </>
  )
}
