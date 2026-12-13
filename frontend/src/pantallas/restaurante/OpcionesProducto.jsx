import { useState } from 'react'
import Campo from '../../componentes/Campo.jsx'
import { grupoNuevo, opcionNueva, paraEditar, prepararGrupos } from '../../restaurante/opciones.js'
import Boton from '../admin/Boton.jsx'
import { useAccion } from '../useAccion.js'

const cambiarEn = (lista, clave, datos) => lista.map((x) => (x.clave === clave ? { ...x, ...datos } : x))
const quitarDe = (lista, clave) => lista.filter((x) => x.clave !== clave)

function Grupo({ grupo: g, alCambiar, alQuitar }) {
  const campo = (nombre) => ({ value: g[nombre], onChange: (e) => alCambiar({ [nombre]: e.target.value }), autoComplete: 'off' })
  const cambiarOpcion = (clave, datos) => alCambiar({ opciones: cambiarEn(g.opciones, clave, datos) })
  return (
    <fieldset className="opciones-lista grupo-opciones">
      <legend>{g.nombre.trim() || 'Grupo nuevo'}</legend>
      <Campo id={`${g.clave}-grupo`} etiqueta="Nombre del grupo" placeholder="Tamaño, Extras, Bebida…" maxLength={40} {...campo('nombre')} />
      <div className="par-campos">
        <Campo id={`${g.clave}-minimo`} etiqueta="Mínimo a elegir" inputMode="numeric" maxLength={2} {...campo('minimo')} />
        <Campo id={`${g.clave}-maximo`} etiqueta="Máximo a elegir" inputMode="numeric" maxLength={2} {...campo('maximo')} />
      </div>
      <p className="nota">Con mínimo 0, el cliente puede no elegir nada.</p>
      {g.opciones.map((o, i) => (
        <div key={o.clave} className="tramo">
          <Campo
            id={`${o.clave}-nombre`} etiqueta={`Opción ${i + 1}`} maxLength={60} autoComplete="off"
            value={o.nombre} onChange={(e) => cambiarOpcion(o.clave, { nombre: e.target.value })}
          />
          <Campo
            id={`${o.clave}-precio`} etiqueta="Extra ($)" inputMode="decimal" placeholder="0" maxLength={9} autoComplete="off"
            value={o.precio} onChange={(e) => cambiarOpcion(o.clave, { precio: e.target.value })}
          />
          <button
            type="button" className="boton boton-secundario" aria-label={`Quitar opción ${i + 1}: ${o.nombre}`}
            onClick={() => alCambiar({ opciones: quitarDe(g.opciones, o.clave) })}
          >×</button>
        </div>
      ))}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={alQuitar}>Quitar grupo</button>
        <button type="button" className="boton boton-secundario" onClick={() => alCambiar({ opciones: [...g.opciones, opcionNueva()] })}>Otra opción</button>
      </div>
    </fieldset>
  )
}

/** Grupos que el cliente elige en la app. Nada se guarda hasta tocar Guardar. @param guardar recibe la lista completa */
export default function OpcionesProducto({ producto: p, guardar, alTerminar }) {
  const [grupos, setGrupos] = useState(() => (p.grupos.length > 0 ? paraEditar(p.grupos) : [grupoNuevo()]))
  const { ocupado, error, ejecutar } = useAccion()

  function enviar(evento) {
    evento.preventDefault()
    ejecutar(async () => {
      await guardar(prepararGrupos(grupos))
      alTerminar()
    })
  }

  return (
    <form className="formulario" aria-label={`Opciones de ${p.nombre}`} onSubmit={enviar} noValidate>
      <p className="nota">
        Solo se eligen en los pedidos de la app. Para un combo, crea un producto con su precio en la sección Combos y agrega aquí lo que se elige, por ejemplo la bebida.
      </p>
      {grupos.map((g) => (
        <Grupo
          key={g.clave}
          grupo={g}
          alCambiar={(datos) => setGrupos((actuales) => cambiarEn(actuales, g.clave, datos))}
          alQuitar={() => setGrupos((actuales) => quitarDe(actuales, g.clave))}
        />
      ))}
      {grupos.length === 0 && <p>Sin grupos: al guardar, este producto queda sin opciones.</p>}
      <button type="button" className="boton boton-secundario" onClick={() => setGrupos([...grupos, grupoNuevo()])}>Agregar grupo</button>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={alTerminar}>Volver</button>
        <Boton tipo="submit" disabled={ocupado}>Guardar opciones</Boton>
      </div>
    </form>
  )
}
