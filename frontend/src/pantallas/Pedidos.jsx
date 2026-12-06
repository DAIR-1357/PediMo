import { formatoFechaHora, formatoPesos, textoEstado } from '../formato.js'
import FormularioMotivo from './FormularioMotivo.jsx'

export default function Pedidos({ vista, estado, acciones }) {
  const pendientes = vista.cola.filter((c) => c.estado === 'PENDIENTE').length
  const conError = vista.cola.filter((c) => c.estado === 'ERROR')

  return (
    <>
      <section className="sincronizacion" aria-label="Sincronización">
        <div>
          <p>
            {vista.ultimaSincronizacion
              ? `Última sincronización: ${formatoFechaHora(vista.ultimaSincronizacion)}`
              : 'Todavía no se han descargado pedidos'}
          </p>
          {pendientes > 0 && (
            <p><strong>{pendientes === 1 ? '1 cambio por enviar' : `${pendientes} cambios por enviar`}</strong></p>
          )}
        </div>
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
        <p className="vacio">
          No tienes pedidos asignados. <a href="#/disponibles">Ver disponibles</a>
        </p>
      )}
      {vista.pedidos.map((p) => (
        <a key={p.id} className="tarjeta tarjeta-enlace" href={`#/pedidos/${p.id}`}>
          <span className="fila">
            <strong>Pedido {p.id}</strong>
            <span className="estado">{textoEstado(p.estado)}{p.porEnviar && ', por enviar'}</span>
          </span>
          <span>{p.restaurante?.nombre}</span>
          <span>{p.clienteNombre}, {p.clienteDireccion}</span>
          <span className="fila">
            <span>Cobrar al cliente</span>
            <strong>{formatoPesos(p.totalCobrarCentavos)}</strong>
          </span>
        </a>
      ))}
    </>
  )
}
