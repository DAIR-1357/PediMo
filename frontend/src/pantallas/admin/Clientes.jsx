import { useState } from 'react'
import Campo from '../../componentes/Campo.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { formatoDia } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import FormularioMotivo from '../FormularioMotivo.jsx'
import { useAccion } from '../useAccion.js'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'

function Cliente({ cliente: c, bloquear, desbloquear }) {
  const bloqueado = c.bloqueadoPorImpago || c.motivoBloqueo !== null
  return (
    <li className="tarjeta">
      <h2>{c.nombre}</h2>
      <p><a href={`tel:${c.telefono}`}>{c.telefono}</a></p>
      {c.cantidadPedidos !== undefined && <p>Pedidos en la app: {c.cantidadPedidos}</p>}
      {c.motivoBloqueo !== null && <p><strong>Lo bloqueaste:</strong> {c.motivoBloqueo}</p>}
      {c.impagos.map((i) => (
        <div key={i.pedidoId}>
          <h3>Pedido {i.pedidoId}, {formatoDia(i.dia)}</h3>
          <p><strong>{i.ausente ? 'No salió a recibirlo' : 'No pagó'}</strong></p>
          <p>{i.restaurante}. Debía pagar {formatoPesos(i.totalCentavos)}</p>
          <p>{i.repartidor} escribió: {i.motivo}</p>
        </div>
      ))}
      {bloqueado ? (
        <FormularioMotivo
          key="desbloquear"
          textoAbrir="Desbloquear"
          pregunta="¿Por qué lo desbloqueas? Podrá volver a pedir."
          textoConfirmar="Confirmar desbloqueo"
          alConfirmar={(motivo) => desbloquear(c.id, motivo)}
        />
      ) : (
        <FormularioMotivo
          key="bloquear"
          textoAbrir="Bloquear"
          pregunta="¿Por qué lo bloqueas? Él no lo lee. Podrá entrar y ver sus pedidos, pero no pedir."
          textoConfirmar="Confirmar bloqueo"
          alConfirmar={(motivo) => bloquear(c.id, motivo)}
        />
      )}
    </li>
  )
}

function Buscar({ api, desbloquear, bloquear }) {
  const [cliente, setCliente] = useState(null)
  const { ocupado, error, ejecutar } = useAccion()

  function buscar(evento) {
    evento.preventDefault()
    const telefono = new FormData(evento.currentTarget).get('telefono')
    setCliente(null)
    ejecutar(async () => setCliente(await api.buscarCliente(telefono)))
  }
  const ySeVuelveABuscar = (accion) => async (id, motivo) => {
    await accion(id, motivo)
    setCliente(await api.buscarCliente(cliente.telefono))
  }

  return (
    <section className="contenido" aria-label="Buscar un cliente">
      <form className="formulario" onSubmit={buscar} noValidate>
        <Campo id="telefono-cliente" name="telefono" etiqueta="Buscar por teléfono" inputMode="tel" autoComplete="off" ayuda="Los 10 dígitos, para verlo, bloquearlo o desbloquearlo" />
        {error && <p className="texto-error" role="alert">{error}</p>}
        <Boton tipo="submit" clase="boton-secundario" disabled={ocupado}>Buscar</Boton>
      </form>
      {cliente && <ul className="lista rejilla"><Cliente cliente={cliente} bloquear={ySeVuelveABuscar(bloquear)} desbloquear={ySeVuelveABuscar(desbloquear)} /></ul>}
    </section>
  )
}

/** Clientes de la app que no pueden pedir: no pagaron, no salieron a recibir, o los bloqueó el administrador. */
export default function Clientes({ api }) {
  const consulta = useConsulta(api.obtenerBloqueados)

  async function desbloquear(id, motivo) {
    await api.desbloquearCliente(id, motivo)
    consulta.recargar()
  }
  async function bloquear(id, motivo) {
    await api.bloquearCliente(id, motivo)
    consulta.recargar()
  }

  return (
    <>
      <Buscar api={api} bloquear={bloquear} desbloquear={desbloquear} />
      <h2>Bloqueados</h2>
      <p className="nota">No pueden pedir en la app: los bloqueaste tú, o un repartidor marcó que no pagaron o que no salieron a recibir un pedido en efectivo. Llámales antes de desbloquearlos.</p>
      <ConConsulta consulta={consulta}>
        {(clientes) => (
          <>
            {clientes.length === 0 && <Vacio icono="clientes">No hay clientes bloqueados.</Vacio>}
            <ul className="lista rejilla">
              {clientes.map((c) => <Cliente key={c.id} cliente={c} bloquear={bloquear} desbloquear={desbloquear} />)}
            </ul>
          </>
        )}
      </ConConsulta>
    </>
  )
}
