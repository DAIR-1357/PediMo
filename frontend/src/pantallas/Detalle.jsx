import { useCallback } from 'react'
import Aviso from '../componentes/Aviso.jsx'
import BarraAccion from '../componentes/BarraAccion.jsx'
import Estado from '../componentes/Estado.jsx'
import FormularioClave from '../componentes/FormularioClave.jsx'
import Icono from '../componentes/Icono.jsx'
import PuntoMapa from '../componentes/PuntoMapa.jsx'
import Vacio from '../componentes/Vacio.jsx'
import { formatoHora, formatoPesos, textoEstado } from '../formato.js'
import { enlaceRuta } from '../repartidor/navegacion.js'
import { accionesPermitidas, CAUSA_IMPAGO, CAUSA_MENOR, gananciaPedido, notaCancelar, notaCobroMenor, notaGanancia, notaPago, pagoAlRestaurante, puedeEsperar, puedeMarcarImpago, puedeMarcarMenor } from '../repartidor/reglas.js'
import { irA } from '../rutas.js'
import Chat from './Chat.jsx'
import EsperaCliente from './EsperaCliente.jsx'
import FormularioMotivo from './FormularioMotivo.jsx'
import PorConfirmar from './PorConfirmar.jsx'
import { useAccion } from './useAccion.js'

function ChatCliente({ pedidoId, acciones }) {
  return (
    <Chat
      yo="REPARTIDOR"
      otro="el cliente"
      abrir="Escribir al cliente"
      nota="No le pidas aquí su clave de entrega: te la dice al recibir el pedido."
      obtener={useCallback(() => acciones.obtenerChat(pedidoId), [acciones, pedidoId])}
      enviar={(mensaje) => acciones.enviarMensaje(pedidoId, mensaje)}
      marcarLeido={useCallback((hasta) => acciones.marcarLeido(pedidoId, hasta), [acciones, pedidoId])}
    />
  )
}

function ComoLlegar({ destino, vehiculo }) {
  return (
    <a className="boton boton-secundario" href={enlaceRuta(destino, vehiculo)} target="_blank" rel="noreferrer">
      <Icono nombre="ruta" />Cómo llegar
    </a>
  )
}

/** @param vehiculo tipo de vehículo del perfil, o null si todavía no se sabe */
export default function Detalle({ pedidoId, vista, acciones, vehiculo = null }) {
  const { ocupado, error, ejecutar } = useAccion()
  const pedido = vista.pedidos.find((p) => p.id === pedidoId)

  if (!pedido) {
    return (
      <Vacio icono="pedidos">
        El pedido {pedidoId} ya no está en tu lista. <a href="#/pedidos">Volver a mis pedidos</a>
      </Vacio>
    )
  }

  const permitidas = accionesPermitidas(pedido)
  const registrar = (a, datos) => acciones.registrarCambio({ pedidoId, a, ...datos })

  async function terminar(a, datos) {
    await registrar(a, datos)
    irA('#/pedidos')
  }

  return (
    <>
      <a className="volver" href="#/pedidos"><Icono nombre="volver" />Volver a mis pedidos</a>
      <article className="tarjeta">
        <div className="fila">
          <h2>Pedido {pedido.id}</h2>
          <Estado valor={pedido.estado}>{textoEstado(pedido.estado)}{pedido.porEnviar && ', por enviar'}</Estado>
        </div>
        {pedido.restaurante && (
          <div>
            <h3>Recoger</h3>
            <p>{pedido.restaurante.nombre}</p>
            <p>{pedido.restaurante.direccion}</p>
            <p>{pedido.restaurante.contacto}</p>
            {pedido.estado === 'ASIGNADO' && <ComoLlegar destino={pedido.restaurante} vehiculo={vehiculo} />}
            {pedido.estado === 'ASIGNADO' && pedido.listoEn && <p><strong>Ya está listo desde las {formatoHora(pedido.listoEn)}</strong></p>}
            {pedido.estado === 'ASIGNADO' && pedido.codigoRecogida && (
              <>
                <p className="clave">{pedido.codigoRecogida}</p>
                <p className="nota">Enséñale este código al negocio: él ve el mismo. No es la clave del cliente.</p>
              </>
            )}
          </div>
        )}
        <div>
          <h3>Entregar</h3>
          {pedido.requiereEdad && <p><strong>Lleva alcohol: pide una identificación. Solo se entrega a mayores de 18 años.</strong></p>}
          {pedido.programadoPara && <p><strong>El cliente lo espera a las {formatoHora(pedido.programadoPara)}</strong></p>}
          {pedido.receptor && (
            <>
              <p><strong>Lo recibe {pedido.receptor.nombre}</strong></p>
              <p><a href={`tel:${pedido.receptor.telefono}`}>{pedido.receptor.telefono}</a></p>
            </>
          )}
          <p>{pedido.receptor && 'Lo pidió '}{pedido.clienteNombre}</p>
          <p>{pedido.clienteDireccion} ({pedido.distanciaKm} km)</p>
          <p><a href={`tel:${pedido.clienteTelefono}`}>{pedido.clienteTelefono}</a></p>
          {pedido.notas && <p className="texto-libre"><strong>Notas:</strong> {pedido.notas}</p>}
          {pedido.estado === 'RECOGIDO' && <ComoLlegar destino={{ ubicacion: pedido.destino, direccion: pedido.clienteDireccion }} vehiculo={vehiculo} />}
          {pedido.destino && <PuntoMapa de="entrega" ubicacion={pedido.destino} />}
        </div>
        <dl className="montos">
          <dt>Pagas al negocio</dt>
          <dd>{formatoPesos(pagoAlRestaurante(pedido))}</dd>
          <dt className="monto-principal">Cobras al cliente</dt>
          <dd className="monto-principal">{formatoPesos(pedido.totalCobrarCentavos)}</dd>
          <dt>Tu ganancia</dt>
          <dd>{formatoPesos(gananciaPedido(pedido))}</dd>
        </dl>
        {notaGanancia(pedido) && <p className="nota">{notaGanancia(pedido)}</p>}
        {notaCobroMenor(pedido) && <p className="nota">{notaCobroMenor(pedido)}</p>}
        {notaPago(pedido) && <p className="nota">{notaPago(pedido)}</p>}
      </article>

      {pedido.origen === 'APP' && ['ASIGNADO', 'RECOGIDO'].includes(pedido.estado) && <ChatCliente pedidoId={pedidoId} acciones={acciones} />}
      {permitidas.avisarPlataforma && (
        <Aviso tipo="error" role="alert">
          Clave bloqueada por intentos fallidos: <a href={`#/soporte/${pedido.id}`}>avisa a soporte</a>.
        </Aviso>
      )}
      <a className="volver" href={`#/soporte/${pedido.id}`}><Icono nombre="soporte" />Reportar un problema</a>
      {puedeEsperar(pedido) && (
        <EsperaCliente
          pedido={pedido}
          avisar={() => acciones.avisarEspera(pedidoId)}
          cancelar={(motivo, causa) => terminar('CANCELADO', { motivo, causa })}
        />
      )}
      {puedeMarcarMenor(pedido) && (
        <FormularioMotivo
          textoAbrir="Es menor de edad o no trae identificación"
          pregunta="¿Qué pasó?"
          nota={pedido.metodoPago === 'TARJETA'
            ? 'No entregues el pedido. Regresa los productos al negocio si se puede. Pedimo revisará el pedido para pagarte tu envío.'
            : `No entregues el pedido. ${pedido.pagadoAnticipado ? 'Regresa los productos al negocio.' : 'Regresa los productos al negocio para que te devuelva tu dinero.'}`}
          textoConfirmar="Cancelar por la edad"
          alConfirmar={(motivo) => terminar('CANCELADO', { motivo, causa: CAUSA_MENOR })}
        />
      )}
      {puedeMarcarImpago(pedido) && (
        <FormularioMotivo
          textoAbrir="El cliente no pagó"
          pregunta="¿Qué pasó?"
          nota={pedido.pagadoAnticipado
            ? 'No entregues el pedido. Se cancela y el cliente no podrá volver a pedir en la app hasta que Pedimo lo revise.'
            : 'No entregues el pedido. Regresa los productos al negocio para que te devuelva tu dinero. El cliente no podrá volver a pedir en la app hasta que Pedimo lo revise.'}
          textoConfirmar="Confirmar que no pagó"
          alConfirmar={(motivo) => terminar('CANCELADO', { motivo, causa: CAUSA_IMPAGO })}
        />
      )}
      {permitidas.soltar && (
        <FormularioMotivo
          textoAbrir="No puedo llevarlo"
          pregunta="¿Por qué no puedes llevarlo?"
          nota="El pedido regresa a la lista para que otro repartidor lo tome."
          textoConfirmar="Soltar pedido"
          alConfirmar={(motivo) => terminar('PENDIENTE', { motivo })}
        />
      )}
      {permitidas.cancelar && (
        <FormularioMotivo
          textoAbrir="Cancelar pedido"
          pregunta="¿Por qué se cancela el pedido?"
          nota={notaCancelar(pedido)}
          textoConfirmar="Confirmar cancelación"
          alConfirmar={(motivo) => terminar('CANCELADO', { motivo })}
        />
      )}
      {permitidas.recoger && pedido.confirmarAntesDe && (
        <PorConfirmar hasta={pedido.confirmarAntesDe} confirmar={() => acciones.confirmarPedido(pedidoId)} />
      )}
      {permitidas.recoger && !pedido.confirmarAntesDe && (
        <BarraAccion>
          {error && <p className="texto-error" role="alert">{error}</p>}
          <button type="button" className="boton" disabled={ocupado} onClick={() => ejecutar(() => registrar('RECOGIDO'))}>
            Marcar recogido
          </button>
        </BarraAccion>
      )}
      {permitidas.entregar && (
        <BarraAccion>
          <FormularioClave requiereEdad={pedido.requiereEdad === true} alEntregar={(claveEntrega, edadConfirmada) => terminar('ENTREGADO', { claveEntrega, edadConfirmada })} />
        </BarraAccion>
      )}
    </>
  )
}
