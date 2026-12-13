import { useState } from 'react'
import Estado from '../../componentes/Estado.jsx'
import Icono from '../../componentes/Icono.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from '../admin/Boton.jsx'
import ConConsulta from '../admin/ConConsulta.jsx'
import Confirmacion from '../admin/Confirmacion.jsx'
import { useAccion } from '../useAccion.js'
import FormularioDireccion from './FormularioDireccion.jsx'

function Direccion({ direccion: d, editar, preferir, borrar }) {
  const { ocupado, error, ejecutar } = useAccion()
  return (
    <li className="tarjeta">
      <div className="fila">
        <h2>{d.etiqueta}</h2>
        {d.predeterminada && <Estado valor="ACTIVO">Predeterminada</Estado>}
      </div>
      <p>{d.direccion}</p>
      {d.referencias && <p className="nota">{d.referencias}</p>}
      {error && <p className="texto-error" role="alert">{error}</p>}
      <Boton clase="boton-secundario" onClick={editar}>Editar {d.etiqueta}</Boton>
      {!d.predeterminada && (
        <Boton clase="boton-secundario" disabled={ocupado} onClick={() => ejecutar(preferir)}>Hacer predeterminada {d.etiqueta}</Boton>
      )}
      <Confirmacion
        textoAbrir={`Borrar ${d.etiqueta}`}
        pregunta="Los pedidos que ya hiciste no cambian."
        textoConfirmar="Confirmar: borrar"
        alConfirmar={borrar}
      />
    </li>
  )
}

export default function Direcciones({ api }) {
  const consulta = useConsulta(api.obtenerDirecciones)
  const [editando, setEditando] = useState(null) // null, 'nueva' o la dirección

  async function aplicar(accion) {
    await accion()
    setEditando(null)
    consulta.recargar()
  }

  if (editando !== null) {
    const nueva = editando === 'nueva'
    return (
      <FormularioDireccion
        direccion={nueva ? undefined : editando}
        guardar={(datos) => aplicar(() => (nueva ? api.crearDireccion(datos) : api.editarDireccion(editando.id, datos)))}
        alCancelar={() => setEditando(null)}
      />
    )
  }
  return (
    <>
      <a className="volver" href="#/c/perfil"><Icono nombre="volver" />Volver a mi perfil</a>
      <ConConsulta consulta={consulta}>
        {(direcciones) => (
          <>
            {direcciones.length === 0 && <Vacio icono="mapa">Guarda la dirección donde quieres recibir tus pedidos.</Vacio>}
            <ul className="lista rejilla">
              {direcciones.map((d) => (
                <Direccion
                  key={d.id}
                  direccion={d}
                  editar={() => setEditando(d)}
                  preferir={() => aplicar(() => api.editarDireccion(d.id, { predeterminada: true }))}
                  borrar={() => aplicar(() => api.borrarDireccion(d.id))}
                />
              ))}
            </ul>
            <Boton onClick={() => setEditando('nueva')}>Agregar dirección</Boton>
          </>
        )}
      </ConConsulta>
    </>
  )
}
