import { useState } from 'react'
import { diaLocal } from '../../cierre.js'
import Aviso from '../../componentes/Aviso.jsx'
import Campo from '../../componentes/Campo.jsx'
import { agregarFecha, quitarFecha, textoRangos } from '../../restaurante/horario.js'
import { formatoDia } from '../../restaurante/textos.js'
import Boton from '../admin/Boton.jsx'
import { useAccion } from '../useAccion.js'

/** Días festivos y vacaciones: ese día mandan sobre el horario semanal. Cada cambio se guarda al momento. */
export default function FechasEspeciales({ fechas, guardar }) {
  const [cerrado, setCerrado] = useState(true)
  const { ocupado, error, ejecutar } = useAccion()
  const hoy = diaLocal(new Date())
  const lista = Object.entries(fechas).filter(([dia]) => dia >= hoy).sort(([a], [b]) => a.localeCompare(b))

  function alEnviar(evento) {
    evento.preventDefault()
    const formulario = evento.currentTarget
    const { dia, abre, cierra } = Object.fromEntries(new FormData(formulario))
    ejecutar(async () => {
      await guardar(agregarFecha(fechas, dia, cerrado ? null : [abre, cierra]))
      formulario.reset()
      setCerrado(true)
    })
  }

  return (
    <form className="tarjeta" aria-labelledby="titulo-fechas" onSubmit={alEnviar} noValidate>
      <h2 id="titulo-fechas">Días festivos y fechas especiales</h2>
      <p className="nota">Ese día vale lo que pongas aquí, y no tu horario de la semana.</p>
      {lista.length > 0 && (
        <ul className="lista">
          {lista.map(([dia, rangos]) => (
            <li key={dia} className="fila">
              <span><strong>{formatoDia(dia)}</strong><br />{textoRangos(rangos)}</span>
              <button type="button" className="boton-texto" disabled={ocupado} aria-label={`Quitar el ${formatoDia(dia)}`} onClick={() => ejecutar(() => guardar(quitarFecha(fechas, dia)))}>Quitar</button>
            </li>
          ))}
        </ul>
      )}
      <Campo id="dia-especial" name="dia" etiqueta="Fecha" type="date" min={hoy} />
      <label className="casilla">
        <input type="checkbox" checked={cerrado} onChange={(e) => setCerrado(e.target.checked)} />
        <span>Ese día no abro</span>
      </label>
      {!cerrado && (
        <div className="rango-horario">
          <input type="time" name="abre" aria-label="Ese día abro a las" defaultValue="09:00" />
          <span>a</span>
          <input type="time" name="cierra" aria-label="Ese día cierro a las" defaultValue="14:00" />
        </div>
      )}
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <Boton tipo="submit" clase="boton-secundario" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Agregar fecha'}</Boton>
    </form>
  )
}
