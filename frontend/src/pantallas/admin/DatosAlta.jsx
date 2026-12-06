import { useState } from 'react'
import { soloCambios } from '../../admin/datos.js'
import Boton from './Boton.jsx'
import FormularioDatos from './FormularioDatos.jsx'

/** Tarjeta con los datos de un restaurante o repartidor (children) y su formulario de edición. */
export default function DatosAlta({ titulo, actual, campos, preparar, guardar, children }) {
  const [editando, setEditando] = useState(false)
  return (
    <section className="tarjeta" aria-label="Datos">
      <h2>{titulo}</h2>
      {editando ? (
        <FormularioDatos
          campos={campos}
          textoGuardar="Guardar datos"
          alGuardar={async (valores) => {
            await guardar(soloCambios(actual, preparar(valores)))
            setEditando(false)
          }}
          alCancelar={() => setEditando(false)}
        />
      ) : (
        <>
          {children}
          <Boton clase="boton-secundario" onClick={() => setEditando(true)}>Editar datos</Boton>
        </>
      )}
    </section>
  )
}
