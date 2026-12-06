import { useState } from 'react'
import { CAMPOS_RECLAMO, prepararReclamo } from '../../admin/datos.js'
import Boton from './Boton.jsx'
import FormularioDatos from './FormularioDatos.jsx'

/** Registra un reclamo de un pedido terminado. El servidor admite uno abierto por pedido: repetirlo no duplica. */
export default function NuevoReclamo({ api, pedidoId }) {
  const [abierto, setAbierto] = useState(false)
  const [registrado, setRegistrado] = useState(false)

  if (registrado) return <p role="status">Reclamo registrado. Revísalo en <a href="#/admin/reclamos">Reclamos</a>.</p>
  if (!abierto) {
    return <Boton clase="boton-secundario" onClick={() => setAbierto(true)}>Registrar reclamo</Boton>
  }
  return (
    <FormularioDatos
      campos={CAMPOS_RECLAMO}
      textoGuardar="Guardar reclamo"
      alGuardar={async (valores) => {
        await api.crearReclamo({ pedidoId, ...prepararReclamo(valores) })
        setRegistrado(true)
      }}
      alCancelar={() => setAbierto(false)}
    />
  )
}
