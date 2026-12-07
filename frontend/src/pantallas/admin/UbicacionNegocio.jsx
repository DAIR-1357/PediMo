import { useState } from 'react'
import Mapa from '../Mapa.jsx'
import { useAccion } from '../useAccion.js'
import Boton from './Boton.jsx'

/** @param guardar recibe { latitud, longitud } */
export default function UbicacionNegocio({ ubicacion, guardar }) {
  const [editando, setEditando] = useState(false)
  const [nueva, setNueva] = useState(null)
  const { ocupado, error, ejecutar } = useAccion()

  function cerrar() {
    setEditando(false)
    setNueva(null)
  }

  return (
    <section className="tarjeta" aria-label="Ubicación">
      <h2>Ubicación</h2>
      {editando ? (
        <>
          <Mapa key="editar" inicial={ubicacion} alMarcar={setNueva} />
          {error && <p className="texto-error" role="alert">{error}</p>}
          <div className="botones">
            <button type="button" className="boton boton-secundario" onClick={cerrar}>Volver</button>
            <Boton
              disabled={ocupado || nueva === null}
              onClick={() => ejecutar(async () => {
                await guardar(nueva)
                cerrar()
              })}
            >
              Guardar ubicación
            </Boton>
          </div>
        </>
      ) : (
        <>
          {ubicacion
            ? <Mapa key={`${ubicacion.latitud},${ubicacion.longitud}`} inicial={ubicacion} />
            : <p className="nota">Sin ubicación en el mapa.</p>}
          <Boton clase="boton-secundario" onClick={() => setEditando(true)}>{ubicacion ? 'Cambiar ubicación' : 'Marcar en el mapa'}</Boton>
        </>
      )}
    </section>
  )
}
