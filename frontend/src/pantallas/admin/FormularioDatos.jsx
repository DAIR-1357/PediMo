import { useId } from 'react'
import { useAccion } from '../useAccion.js'
import Boton from './Boton.jsx'

/**
 * Formulario de alta o edición. Los campos no pasan por el estado de React: se leen una vez al guardar.
 * @param campos [{ nombre, etiqueta, inicial?, ayuda?, modo?, tipo?, largo?, opciones? }] modo: inputMode del teclado del teléfono.
 *   largo: texto de varias líneas. opciones: [[valor, texto]] para elegir de una lista
 * @param alGuardar recibe { [nombre]: texto }. Si lanza un error, se muestra y no se borra lo escrito.
 */
export default function FormularioDatos({ campos, textoGuardar, alGuardar, alCancelar }) {
  const id = useId()
  const { ocupado, error, ejecutar } = useAccion()

  function guardar(evento) {
    evento.preventDefault()
    const valores = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(() => alGuardar(valores))
  }

  return (
    <form className="formulario" onSubmit={guardar} noValidate autoComplete="off">
      {campos.map(({ nombre, etiqueta, inicial = '', ayuda, modo, tipo, largo, opciones }) => {
        const comunes = { id: `${id}-${nombre}`, name: nombre, defaultValue: inicial, 'aria-describedby': ayuda ? `${id}-${nombre}-ayuda` : undefined }
        return (
          <div key={nombre} className="campo">
            <label htmlFor={comunes.id}>{etiqueta}</label>
            {opciones ? (
              <select {...comunes}>{opciones.map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}</select>
            ) : largo ? <textarea rows={5} {...comunes} /> : <input type={tipo} inputMode={modo} autoComplete="off" {...comunes} />}
            {ayuda && <p id={`${id}-${nombre}-ayuda`} className="nota">{ayuda}</p>}
          </div>
        )
      })}
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={alCancelar}>Volver</button>
        <Boton tipo="submit" disabled={ocupado}>{textoGuardar}</Boton>
      </div>
    </form>
  )
}
