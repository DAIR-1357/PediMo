import { useEffect } from 'react'
import { formatoHora } from '../formato.js'
import { useAccion } from '../pantallas/useAccion.js'
import Aviso from './Aviso.jsx'

const ESPERA_MINIMA_MS = 30_000 // si el reloj del teléfono va adelantado, no se consulta sin parar
const ESPERA_MAXIMA_MS = 3_600_000

/** @param consulta resultado de useConsulta con { disponibleHasta, aceptaAutomatico }. El cambio va directo al servidor: no se guarda sin señal. */
export default function Disponibilidad({ consulta, cambiar, cambiarAutomatico, bloqueado }) {
  const { datos, error: errorConsulta, recargar } = consulta
  const { ocupado, error, ejecutar } = useAccion()

  // Al llegar la hora se vuelve a consultar, para no seguir mostrándolo disponible.
  useEffect(() => {
    if (!datos?.disponibleHasta) return
    const falta = new Date(datos.disponibleHasta).getTime() - Date.now()
    const reloj = setTimeout(recargar, Math.min(Math.max(falta, ESPERA_MINIMA_MS), ESPERA_MAXIMA_MS))
    return () => clearTimeout(reloj)
  }, [datos, recargar])

  if (!datos) return errorConsulta && !bloqueado ? <Aviso tipo="error" role="alert">{errorConsulta}</Aviso> : null
  const disponible = datos.disponibleHasta !== null

  // También si falla: pudo aplicarse y perderse la respuesta.
  async function aplicar(accion) {
    await ejecutar(accion)
    recargar()
  }

  return (
    <section className="tarjeta" aria-label="Disponibilidad">
      <div role="status">
        <strong>{disponible ? 'Estás disponible' : 'No estás disponible'}</strong>
        <p className="nota">
          {disponible
            ? `Puedes tomar pedidos. Termina: ${formatoHora(datos.disponibleHasta)}`
            : 'No recibes pedidos nuevos. Los que ya tomaste siguen en tu lista.'}
        </p>
      </div>
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      <button type="button" className={disponible ? 'boton boton-secundario' : 'boton'} disabled={ocupado || bloqueado} onClick={() => aplicar(() => cambiar(!disponible))}>
        {disponible ? 'Dejar de recibir' : 'Activarme'}
      </button>
      {disponible && (
        <div className="campo">
          <label className="casilla">
            <input type="checkbox" checked={datos.aceptaAutomatico} disabled={ocupado || bloqueado} onChange={() => aplicar(() => cambiarAutomatico(!datos.aceptaAutomatico))} />
            <span>Aceptar pedidos en automático</span>
          </label>
          <p className="nota">Si no llevas ninguno, te asignamos el siguiente. Tienes 3 minutos para tocar “Voy por él”; si no, pasa a otro y esto se apaga.</p>
        </div>
      )}
    </section>
  )
}
