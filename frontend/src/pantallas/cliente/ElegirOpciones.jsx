import { useId, useState } from 'react'
import { formatoPesos } from '../../formato.js'
import { alternarOpcion, contarElegidas, detallarOpciones, grupoIncompleto, sumarExtras, textoRegla } from '../../opciones.js'

/** @param alElegir recibe las opciones para el carrito */
export default function ElegirOpciones({ producto: p, alElegir, alCancelar }) {
  const id = useId()
  const [elegidas, setElegidas] = useState([])
  const falta = grupoIncompleto(p.grupos, elegidas)
  const opciones = detallarOpciones(p.grupos, elegidas)

  return (
    <form
      className="formulario"
      aria-label={`Opciones de ${p.nombre}`}
      onSubmit={(e) => {
        e.preventDefault()
        alElegir(opciones)
      }}
    >
      {p.grupos.map((g) => {
        const unica = g.minimo === 1 && g.maximo === 1
        const llena = g.maximo > 1 && contarElegidas(g, elegidas) >= g.maximo
        return (
          <fieldset key={g.id} className="opciones-lista">
            <legend>{g.nombre} <span className="nota">{textoRegla(g)}</span></legend>
            {g.opciones.map((o) => {
              const marcada = elegidas.includes(o.id)
              return (
                <label key={o.id}>
                  <input
                    type={unica ? 'radio' : 'checkbox'}
                    name={`${id}-${g.id}`}
                    checked={marcada}
                    disabled={llena && !marcada}
                    onChange={() => setElegidas(alternarOpcion(g, elegidas, o.id))}
                  />
                  <span className="crece">{o.nombre}</span>
                  {o.precioExtraCentavos > 0 && <span>+{formatoPesos(o.precioExtraCentavos)}</span>}
                </label>
              )
            })}
          </fieldset>
        )
      })}
      {falta && <p className="nota" role="status">Falta elegir: {falta}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={alCancelar}>Volver</button>
        <button type="submit" className="boton" disabled={falta !== null}>Agregar {formatoPesos(p.precioCentavos + sumarExtras(opciones))}</button>
      </div>
    </form>
  )
}
