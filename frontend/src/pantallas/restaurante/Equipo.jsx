import { useState } from 'react'
import Aviso from '../../componentes/Aviso.jsx'
import BarraAccion from '../../componentes/BarraAccion.jsx'
import Campo from '../../componentes/Campo.jsx'
import Icono from '../../componentes/Icono.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from '../admin/Boton.jsx'
import ConConsulta from '../admin/ConConsulta.jsx'
import Confirmacion from '../admin/Confirmacion.jsx'
import EnlaceWhatsApp from '../admin/EnlaceWhatsApp.jsx'
import { useAccion } from '../useAccion.js'

/** Nombre (solo en el alta) y teléfono al que se envía el enlace. */
function Formulario({ id, conNombre, telefono = '', texto, alEnviar, alCancelar }) {
  const { ocupado, error, ejecutar } = useAccion()

  function enviar(evento) {
    evento.preventDefault()
    const datos = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(async () => {
      if (conNombre && datos.nombre.trim() === '') throw new Error('Escribe su nombre')
      if (datos.telefono.trim() === '') throw new Error('Escribe su teléfono')
      await alEnviar(datos)
    })
  }

  return (
    <form className="formulario" onSubmit={enviar} noValidate>
      {conNombre && <Campo id={`${id}-nombre`} name="nombre" etiqueta="Nombre" autoComplete="off" />}
      <Campo id={`${id}-telefono`} name="telefono" etiqueta="Teléfono con WhatsApp" ayuda="Ahí le envías el enlace para que elija cómo entrar." type="tel" autoComplete="off" defaultValue={telefono} />
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={alCancelar}>Volver</button>
        <Boton tipo="submit" disabled={ocupado}>{ocupado ? 'Creando…' : texto}</Boton>
      </div>
    </form>
  )
}

function Empleado({ empleado: e, pedirEnlace, quitar }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <li className="tarjeta">
      <h2>{e.nombre}</h2>
      <p>{e.telefonoAcceso}</p>
      {e.enlaceVence ? <p className="nota">Todavía no elige cómo entrar.</p> : <p className="nota">Entra con {[e.conGoogle && 'Google', e.correoAcceso].filter(Boolean).join(' o ')}</p>}
      {abierto ? (
        <Formulario id={`empleado-${e.id}`} telefono={e.telefonoAcceso ?? ''} texto="Crear enlace" alEnviar={({ telefono }) => pedirEnlace(e, telefono)} alCancelar={() => setAbierto(false)} />
      ) : (
        <Boton clase="boton-secundario" onClick={() => setAbierto(true)}>Enlace nuevo para {e.nombre}</Boton>
      )}
      {abierto && <p className="nota">Úsalo si perdió su acceso o cambió de teléfono. Lo anterior deja de servir y se cierra su sesión.</p>}
      <Confirmacion
        textoAbrir={`Quitar a ${e.nombre}`}
        pregunta="Deja de entrar en este momento. Lo que hizo en los pedidos se conserva."
        textoConfirmar="Confirmar"
        alConfirmar={() => quitar(e.id)}
      />
    </li>
  )
}

/** Cuentas de los empleados. Solo la abre el dueño. */
export default function Equipo({ api }) {
  const consulta = useConsulta(api.obtenerEmpleados)
  const [alta, setAlta] = useState(false)
  const [enlace, setEnlace] = useState(null) // { nombre, activacion }: se ve una sola vez

  function mostrarEnlace(nombre, activacion) {
    setAlta(false)
    setEnlace({ nombre, activacion })
    consulta.recargar()
    window.scrollTo(0, 0)
  }

  return (
    <>
      <a className="volver" href="#/restaurante/perfil"><Icono nombre="volver" />Volver a mi perfil</a>
      {enlace && (
        <section className="tarjeta" aria-label="Enlace de acceso">
          <EnlaceWhatsApp {...enlace} alTerminar={() => setEnlace(null)} />
        </section>
      )}
      <ConConsulta consulta={consulta}>
        {(empleados) => (
          <>
            <p className="nota">Tus empleados atienden pedidos, marcan productos agotados y abren, cierran o pausan la tienda. No ven ventas, comisiones ni cortes, y no cambian precios.</p>
            {alta && (
              <section className="tarjeta" aria-labelledby="titulo-empleado">
                <h2 id="titulo-empleado">Nuevo empleado</h2>
                <Formulario
                  id="alta" conNombre texto="Crear cuenta"
                  alEnviar={async (datos) => mostrarEnlace(datos.nombre.trim(), await api.crearEmpleado(datos))}
                  alCancelar={() => setAlta(false)}
                />
              </section>
            )}
            {empleados.length === 0 && !alta && <Vacio icono="clientes">Todavía no agregas a nadie.</Vacio>}
            <ul className="lista rejilla">
              {empleados.map((e) => (
                <Empleado
                  key={`${e.id}-${e.enlaceVence}`} empleado={e}
                  pedirEnlace={async ({ id, nombre }, telefono) => mostrarEnlace(nombre, await api.enlaceEmpleado(id, telefono))}
                  quitar={async (id) => {
                    await api.quitarEmpleado(id)
                    consulta.recargar()
                  }}
                />
              ))}
            </ul>
            {!alta && (
              <BarraAccion>
                <Boton onClick={() => setAlta(true)}>Agregar empleado</Boton>
              </BarraAccion>
            )}
          </>
        )}
      </ConConsulta>
    </>
  )
}
