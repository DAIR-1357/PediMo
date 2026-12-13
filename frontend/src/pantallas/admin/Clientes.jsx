import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { formatoDia } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import FormularioMotivo from '../FormularioMotivo.jsx'
import ConConsulta from './ConConsulta.jsx'

function Cliente({ cliente: c, desbloquear }) {
  return (
    <li className="tarjeta">
      <h2>{c.nombre}</h2>
      <p><a href={`tel:${c.telefono}`}>{c.telefono}</a></p>
      {c.impagos.map((i) => (
        <div key={i.pedidoId}>
          <h3>Pedido {i.pedidoId}, {formatoDia(i.dia)}</h3>
          <p><strong>{i.ausente ? 'No salió a recibirlo' : 'No pagó'}</strong></p>
          <p>{i.restaurante}. Debía pagar {formatoPesos(i.totalCentavos)}</p>
          <p>{i.repartidor} escribió: {i.motivo}</p>
        </div>
      ))}
      <FormularioMotivo
        textoAbrir="Desbloquear"
        pregunta="¿Por qué lo desbloqueas? Podrá volver a pedir."
        textoConfirmar="Confirmar desbloqueo"
        alConfirmar={(motivo) => desbloquear(c.id, motivo)}
      />
    </li>
  )
}

/** Clientes de la app que no pagaron un pedido o no salieron a recibirlo. */
export default function Clientes({ api }) {
  const consulta = useConsulta(api.obtenerBloqueados)

  async function desbloquear(id, motivo) {
    await api.desbloquearCliente(id, motivo)
    consulta.recargar()
  }

  return (
    <>
      <p className="nota">No pueden pedir en la app porque un repartidor marcó que no pagaron, o que no salieron a recibir un pedido en efectivo. Llámales antes de desbloquearlos.</p>
      <ConConsulta consulta={consulta}>
        {(clientes) => (
          <>
            {clientes.length === 0 && <Vacio icono="clientes">No hay clientes bloqueados.</Vacio>}
            <ul className="lista rejilla">
              {clientes.map((c) => <Cliente key={c.id} cliente={c} desbloquear={desbloquear} />)}
            </ul>
          </>
        )}
      </ConConsulta>
    </>
  )
}
