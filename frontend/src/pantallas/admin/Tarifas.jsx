import { useCallback, useRef, useState } from 'react'
import { prepararTramos } from '../../admin/datos.js'
import { centavosAPesos } from '../../admin/montos.js'
import Aviso from '../../componentes/Aviso.jsx'
import { formatoPesos } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { useAccion } from '../useAccion.js'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'

/** Edita una copia de los tramos: una recarga de la consulta no borra lo escrito. */
function Editor({ tramos, guardar, alCancelar }) {
  const siguiente = useRef(tramos.length)
  const [filas, setFilas] = useState(() =>
    tramos.map((t, i) => ({ id: i, km: t.hastaKm, pesos: centavosAPesos(t.tarifaClienteCentavos) })),
  )
  const { ocupado, error, ejecutar } = useAccion()
  const cambiar = (id, campo, valor) => setFilas((fs) => fs.map((f) => (f.id === id ? { ...f, [campo]: valor } : f)))

  function enviar(evento) {
    evento.preventDefault()
    ejecutar(() => guardar(prepararTramos(filas)))
  }

  return (
    <form className="tarjeta" onSubmit={enviar} noValidate>
      <h2>Editar tarifas</h2>
      <ol className="lista">
        {filas.map((f, i) => (
          <li key={f.id} className="tramo">
            <div className="campo">
              <label htmlFor={`km-${f.id}`}>Hasta (km)</label>
              <input id={`km-${f.id}`} inputMode="decimal" autoComplete="off" value={f.km} onChange={(e) => cambiar(f.id, 'km', e.target.value)} />
            </div>
            <div className="campo">
              <label htmlFor={`pesos-${f.id}`}>Tarifa ($)</label>
              <input id={`pesos-${f.id}`} inputMode="numeric" autoComplete="off" value={f.pesos} onChange={(e) => cambiar(f.id, 'pesos', e.target.value)} />
            </div>
            <button
              type="button"
              className="boton boton-peligro"
              aria-label={`Quitar tramo ${i + 1}`}
              onClick={() => setFilas((fs) => fs.filter((x) => x.id !== f.id))}
            >
              Quitar
            </button>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="boton boton-secundario"
        onClick={() => {
          const id = siguiente.current++
          setFilas((fs) => [...fs, { id, km: '', pesos: '' }])
        }}
      >
        Agregar tramo
      </button>
      {error && <p className="texto-error" role="alert">{error}</p>}
      <div className="botones">
        <button type="button" className="boton boton-secundario" onClick={alCancelar}>Volver</button>
        <Boton tipo="submit" disabled={ocupado}>Guardar tarifas</Boton>
      </div>
    </form>
  )
}

export default function Tarifas({ api }) {
  const consulta = useConsulta(useCallback(() => api.obtenerTarifas(), [api]))
  const [editando, setEditando] = useState(false)
  const [guardadas, setGuardadas] = useState(false)
  const { recargar } = consulta

  async function guardar(tramos) {
    await api.guardarTarifas(tramos)
    setEditando(false)
    setGuardadas(true)
    recargar()
  }

  return (
    <>
      <ConConsulta consulta={consulta}>
        {(datos) => (
          <>
            {datos.tarifaMinimaCentavos !== null && (
              <Aviso>
                Tarifa mínima: <strong>{formatoPesos(datos.tarifaMinimaCentavos)}</strong>, en pesos enteros.
              </Aviso>
            )}
            <p className="nota">Los cambios aplican a los pedidos nuevos. Los ya registrados conservan su tarifa.</p>
            {editando ? (
              <Editor tramos={datos.tramos} guardar={guardar} alCancelar={() => setEditando(false)} />
            ) : (
              <section className="tarjeta" aria-label="Tarifas vigentes">
                <h2>Tarifas vigentes</h2>
                {guardadas && <p role="status">Tarifas guardadas.</p>}
                <dl className="montos">
                  {datos.tramos.map((t) => (
                    <div key={t.hastaKm} className="fila-montos">
                      <dt>Hasta {t.hastaKm} km</dt>
                      <dd>{formatoPesos(t.tarifaClienteCentavos)}</dd>
                    </div>
                  ))}
                </dl>
                {datos.tramos.length > 0 && <p className="nota">Más de {datos.tramos.at(-1).hastaKm} km no se atiende.</p>}
                <Boton
                  onClick={() => {
                    setGuardadas(false)
                    setEditando(true)
                  }}
                >
                  Editar tarifas
                </Boton>
              </section>
            )}
          </>
        )}
      </ConConsulta>
    </>
  )
}
