import { useState } from 'react'
import { camposAcceso, prepararAcceso, textoAcceso } from '../../admin/datos.js'
import Boton from './Boton.jsx'
import EnlaceWhatsApp from './EnlaceWhatsApp.jsx'
import FormularioDatos from './FormularioDatos.jsx'

/**
 * Asigna el teléfono con el que entra un repartidor o restaurante y genera el enlace para que cree su contraseña.
 * @param cuenta el repartidor o restaurante, con telefonoAcceso y enlaceVence
 * @param generar recibe el teléfono y devuelve { token, telefono, venceEn }
 * @param alTerminar se llama hasta que se envió: recargar antes podría quitar el enlace de la pantalla
 */
export default function EnviarAcceso({ cuenta, generar, alTerminar }) {
  const [abierto, setAbierto] = useState(false)
  const [activacion, setActivacion] = useState(null)

  async function guardar(valores) {
    const telefono = prepararAcceso(valores)
    try {
      setActivacion(await generar(telefono))
      setAbierto(false)
    } catch (e) {
      if (e.tipo === 'PETICION' || e.tipo === 'ACCESO') throw e
      // Se pudo generar sin que llegara la respuesta, y ese enlace ya no se puede ver.
      throw new Error('No se recibió el enlace y la contraseña anterior pudo dejar de servir. Genera otro cuando tengas señal.', { cause: e })
    }
  }

  function terminar() {
    setActivacion(null)
    alTerminar()
  }

  return (
    <section className="tarjeta" aria-label="Acceso">
      <h2>Acceso</h2>
      {activacion !== null ? (
        <EnlaceWhatsApp nombre={cuenta.nombre} activacion={activacion} alTerminar={terminar} />
      ) : (
        <>
          <p className="nota">{textoAcceso(cuenta)}</p>
          {abierto ? (
            <>
              <p>Su contraseña anterior deja de servir y se cierran sus sesiones abiertas.</p>
              <FormularioDatos
                campos={camposAcceso(cuenta)}
                textoGuardar="Generar enlace"
                alGuardar={guardar}
                alCancelar={() => setAbierto(false)}
              />
            </>
          ) : (
            <Boton clase="boton-secundario" onClick={() => setAbierto(true)}>Enviar enlace de acceso</Boton>
          )}
        </>
      )}
    </section>
  )
}
