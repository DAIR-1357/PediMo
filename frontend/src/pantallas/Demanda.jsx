import { useState } from 'react'
import Barras from '../componentes/Barras.jsx'
import MapaNegocios from '../componentes/MapaNegocios.jsx'
import { useConsulta } from '../restaurante/useConsulta.js'
import EstadoConsulta from './restaurante/EstadoConsulta.jsx'

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
const NIVELES = { ALTA: [3, 'Alta'], MEDIA: [2, 'Media'], BAJA: [1, 'Baja'] }

/** 13 → "1 p.m." */
const textoHora = (hora) => `${hora % 12 || 12} ${hora < 12 ? 'a.m.' : 'p.m.'}`

function Horas({ dias, hoy }) {
  const [dia, setDia] = useState(hoy)
  const { horas } = dias.find((d) => d.dia === dia)
  return (
    <>
      <div className="campo">
        <label htmlFor="dia-demanda">Día</label>
        <select id="dia-demanda" value={dia} onChange={(e) => setDia(Number(e.target.value))}>
          {DIAS.map((texto, i) => <option key={texto} value={i}>{texto}{i === hoy && ' (hoy)'}</option>)}
        </select>
      </div>
      {horas.length === 0 ? (
        <p>Ese día casi no hay pedidos.</p>
      ) : (
        <Barras
          etiqueta={`Pedidos por hora, ${DIAS[dia].toLowerCase()}`}
          filas={horas.map(({ hora, nivel }) => ({ id: hora, texto: textoHora(hora), valor: NIVELES[nivel][0], leyenda: NIVELES[nivel][1] }))}
        />
      )}
      <p className="nota">Según los pedidos de las últimas 4 semanas. No asegura que hoy sea igual.</p>
    </>
  )
}

function Contenido({ obtener }) {
  const consulta = useConsulta(obtener)
  const { datos } = consulta
  if (!datos) return <EstadoConsulta consulta={consulta} />
  return (
    <>
      <h3>En la última hora</h3>
      {datos.negocios.length === 0 ? (
        <p>Ningún negocio ha tenido pedidos en la última hora.</p>
      ) : (
        <>
          <MapaNegocios negocios={datos.negocios} />
          <ul className="lista">
            {datos.negocios.map((n) => (
              <li key={n.id} className="fila"><span>{n.nombre}</span><strong>{n.nivel === 'ALTA' ? 'Muchos pedidos' : 'Con pedidos'}</strong></li>
            ))}
          </ul>
        </>
      )}
      <h3>Horas con más pedidos</h3>
      {datos.dias === null ? <p>Todavía no hay datos suficientes.</p> : <Horas dias={datos.dias} hoy={datos.hoy} />}
    </>
  )
}

/** Dónde y cuándo conviene salir. Se consulta hasta abrirla: el mapa gasta datos. */
export default function Demanda({ obtener, sinConexion }) {
  const [abierta, setAbierta] = useState(false)
  if (sinConexion) return null
  if (!abierta) {
    return <button type="button" className="boton boton-secundario" onClick={() => setAbierta(true)}>Ver dónde y cuándo hay más pedidos</button>
  }
  return (
    <section className="tarjeta" aria-label="Dónde y cuándo hay más pedidos">
      <h2>Dónde y cuándo hay más pedidos</h2>
      <Contenido obtener={obtener} />
      <button type="button" className="boton boton-secundario" onClick={() => setAbierta(false)}>Cerrar</button>
    </section>
  )
}
