import Aviso from '../../componentes/Aviso.jsx'
import FormularioClave from '../../componentes/FormularioClave.jsx'
import { formatoHora } from '../../formato.js'
import Boton from '../admin/Boton.jsx'
import Confirmacion from '../admin/Confirmacion.jsx'
import { useAccion } from '../useAccion.js'

/** El cliente pasa por su pedido: avisarle que está listo, entregarlo con su clave o reportar que nadie llegó. */
export default function EntregarEnLocal({ pedido: p, avisarListo, entregar, noRecogido, esEmpleado }) {
  const { ocupado, error, ejecutar } = useAccion()
  return (
    <section className="tarjeta" aria-labelledby="titulo-local">
      <h2 id="titulo-local">El cliente pasa por él</h2>
      <p>Ya está pagado: no le cobres nada.</p>
      {p.listoEn ? <p>Le avisamos a las {formatoHora(p.listoEn)} que está listo.</p> : (
        <>
          {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
          <Boton disabled={ocupado} onClick={() => ejecutar(avisarListo)}>{ocupado ? 'Avisando…' : 'Avisar que está listo'}</Boton>
        </>
      )}
      {p.claveBloqueada
        ? <Aviso tipo="error" role="alert">Clave bloqueada por intentos fallidos: {esEmpleado ? 'avisa al dueño del negocio' : <a href={`#/restaurante/soporte/${p.id}`}>avisa a soporte</a>}.</Aviso>
        : p.listoEn && <FormularioClave requiereEdad={p.requiereEdad} alEntregar={entregar} />}
      {p.requiereEdad && (
        <Confirmacion
          textoAbrir="Es menor de edad o no trae identificación"
          pregunta="No se lo entregues. El pedido se cancela y Pedimo revisa qué pasó. Si no fue falla del negocio, lo cobras en tu corte."
          textoConfirmar="Cancelar por la edad"
          alConfirmar={() => noRecogido(true)}
        />
      )}
      {p.listoEn && (
        <>
          <p className="nota">Guárdalo hasta las {formatoHora(p.noRecogidoDesde)} y, si nadie llegó, repórtalo: Pedimo revisa qué pasó y te lo paga, salvo que haya sido falla del negocio.</p>
          <Confirmacion
            textoAbrir="Nadie pasó por él"
            pregunta="El pedido se cancela y Pedimo revisa qué pasó. Si no fue falla del negocio, lo cobras en tu corte."
            textoConfirmar="Confirmar que nadie llegó"
            alConfirmar={() => noRecogido(false)}
          />
        </>
      )}
    </section>
  )
}
