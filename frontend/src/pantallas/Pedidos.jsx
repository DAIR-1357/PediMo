import Vacio from '../componentes/Vacio.jsx'
import { formatoFechaHora, formatoHora, formatoPesos, textoEstado } from '../formato.js'
import TarjetaPedido from '../componentes/TarjetaPedido.jsx'
import FormularioMotivo from './FormularioMotivo.jsx'

export default function Pedidos({ vista, estado, acciones }) {
  const conError = vista.cola.filter((c) => c.estado === 'ERROR')

  return (
    <>
      <section className="sincronizacion" aria-label="Sincronización">
        <p className="nota">
          {vista.ultimaSincronizacion
            ? `Última sincronización: ${formatoFechaHora(vista.ultimaSincronizacion)}`
            : 'Todavía no se han descargado pedidos'}
        </p>
        <button type="button" className="boton boton-secundario" disabled={estado.sincronizando} onClick={acciones.sincronizar}>
          Actualizar
        </button>
      </section>

      {conError.map((c) => (
        <section key={c.idCambio} className="tarjeta tarjeta-error">
          <h2>Pedido {c.pedidoId}: no se pudo registrar “{textoEstado(c.a)}”</h2>
          <p>{c.razon}</p>
          <FormularioMotivo
            textoAbrir="Descartar cambio"
            pregunta="¿Por qué descartas este cambio?"
            textoConfirmar="Confirmar descarte"
            alConfirmar={(motivo) => acciones.descartarError(c.idCambio, motivo)}
          />
        </section>
      ))}

      {vista.rechazos.map((r) => (
        <section key={r.idCambio} className="tarjeta tarjeta-error">
          <h2>Pedido {r.pedidoId}: no se aceptó “{textoEstado(r.a)}”</h2>
          <p>Razón: {r.razon}</p>
          <button type="button" className="boton boton-secundario" onClick={() => acciones.descartarRechazo(r.idCambio)}>
            Entendido
          </button>
        </section>
      ))}

      {vista.pedidos.length === 0 && (
        <Vacio icono="pedidos">
          No tienes pedidos asignados. <a href="#/disponibles">Ver disponibles</a>
        </Vacio>
      )}
      {vista.pedidos.map((p) => (
        <TarjetaPedido
          key={p.id}
          href={`#/pedidos/${p.id}`}
          id={p.id}
          estado={p.estado}
          textoEstado={`${textoEstado(p.estado)}${p.porEnviar ? ', por enviar' : ''}`}
          origen={p.restaurante?.nombre}
          destino={`${p.clienteNombre}, ${p.clienteDireccion}`}
          etiquetaMonto="Cobrar al cliente"
          monto={formatoPesos(p.totalCobrarCentavos)}
        >
          {p.estado === 'ASIGNADO' && p.confirmarAntesDe && <p><strong>Te lo asignamos: ábrelo y confirma antes de las {formatoHora(p.confirmarAntesDe)}</strong></p>}
          {p.mensajesSinLeer > 0 && <p><strong>{p.mensajesSinLeer === 1 ? '1 mensaje nuevo' : `${p.mensajesSinLeer} mensajes nuevos`} del cliente</strong></p>}
        </TarjetaPedido>
      ))}
    </>
  )
}
