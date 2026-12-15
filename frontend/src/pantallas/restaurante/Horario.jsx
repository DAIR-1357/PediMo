import { useId, useState } from 'react'
import Aviso from '../../componentes/Aviso.jsx'
import {
  agregarRango, cambiarHora, copiarATodos, DIAS, horarioInicial, MAX_RANGOS, prepararHorario, quitarRango, rangosDe,
} from '../../restaurante/horario.js'
import Boton from '../admin/Boton.jsx'
import { useAccion } from '../useAccion.js'

function Dia({ clave, nombre, horario, setHorario }) {
  const rangos = rangosDe(horario, clave)
  return (
    <fieldset className="dia-horario">
      <legend>{nombre}</legend>
      {rangos.length === 0 && <p className="nota">Cerrado</p>}
      {rangos.map(([abre, cierra], i) => (
        <div key={i} className="rango-horario">
          <input type="time" aria-label={`${nombre}: abre`} value={abre} onChange={(e) => setHorario(cambiarHora(horario, clave, i, 0, e.target.value))} />
          <span>a</span>
          <input type="time" aria-label={`${nombre}: cierra`} value={cierra} onChange={(e) => setHorario(cambiarHora(horario, clave, i, 1, e.target.value))} />
          <button type="button" className="boton-texto" aria-label={`Quitar este horario del ${nombre.toLowerCase()}`} onClick={() => setHorario(quitarRango(horario, clave, i))}>Quitar</button>
        </div>
      ))}
      <div className="acciones-horario">
        {rangos.length < MAX_RANGOS && (
          <button type="button" className="boton-texto" onClick={() => setHorario(agregarRango(horario, clave))}>Agregar horas</button>
        )}
        {rangos.length > 0 && (
          <button type="button" className="boton-texto" onClick={() => setHorario(copiarATodos(horario, clave))}>Copiar a todos los días</button>
        )}
      </div>
    </fieldset>
  )
}

const DE_LA_TIENDA = {
  titulo: 'Horario',
  activar: 'Cerrar y abrir solo, según mi horario',
  sinHorario: 'Sin horario, recibes pedidos a cualquier hora mientras la tienda esté abierta.',
}

/** @param inicial horario guardado, o null: entonces no hay límite de horas. textos: los de la tienda, o los de un producto */
export default function Horario({ inicial, guardar, textos = DE_LA_TIENDA, className = 'tarjeta' }) {
  const idTitulo = useId()
  const [horario, setHorario] = useState(inicial)
  const { ocupado, error, ejecutar } = useAccion()
  return (
    <section className={className} aria-labelledby={idTitulo}>
      <h2 id={idTitulo}>{textos.titulo}</h2>
      <label className="casilla">
        <input type="checkbox" checked={horario !== null} onChange={(e) => setHorario(e.target.checked ? (inicial ?? horarioInicial()) : null)} />
        <span>{textos.activar}</span>
      </label>
      {horario === null ? (
        <p className="nota">{textos.sinHorario}</p>
      ) : (
        <>
          <p className="nota">Si cierras después de la medianoche, escribe la hora tal cual: de 18:00 a 02:00.</p>
          {DIAS.map(([clave, nombre]) => <Dia key={clave} clave={clave} nombre={nombre} horario={horario} setHorario={setHorario} />)}
        </>
      )}
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <Boton disabled={ocupado} onClick={() => ejecutar(() => guardar(horario === null ? null : prepararHorario(horario)))}>
        {ocupado ? 'Guardando…' : 'Guardar horario'}
      </Boton>
    </section>
  )
}
