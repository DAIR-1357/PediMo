import { useState } from 'react'
import { centavosAPesos, pesosACentavos } from '../../admin/montos.js'
import Datos from '../../componentes/Datos.jsx'
import Estado from '../../componentes/Estado.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoFechaHora, formatoPesos } from '../../formato.js'
import { textoEstadoDeposito, textoMetodo } from '../../repartidor/depositos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'
import FormularioDatos from './FormularioDatos.jsx'
import Fotos from './Fotos.jsx'

function Revisar({ deposito: d, api, alResolver }) {
  const [accion, setAccion] = useState(null)
  if (accion === null) {
    return (
      <div className="botones">
        <Boton clase="boton-secundario" onClick={() => setAccion('rechazar')}>Rechazar</Boton>
        <Boton onClick={() => setAccion('aprobar')}>Ya llegó el dinero</Boton>
      </div>
    )
  }
  const aprobar = accion === 'aprobar'
  return (
    <FormularioDatos
      key={accion}
      campos={aprobar
        ? [{ nombre: 'monto', etiqueta: 'Cuánto llegó ($)', inicial: centavosAPesos(d.montoDeclaradoCentavos), modo: 'decimal', ayuda: 'Revísalo en el banco. Se cuenta este monto y ya no se puede cambiar' }]
        : [{ nombre: 'motivo', etiqueta: 'Motivo', ayuda: 'Lo lee el repartidor. Puede mandarlo otra vez' }]}
      textoGuardar={aprobar ? 'Contar el pago' : 'Rechazar comprobante'}
      alCancelar={() => setAccion(null)}
      alGuardar={async ({ monto, motivo }) => {
        if (aprobar) await api.aprobarDeposito(d.id, pesosACentavos(monto, 'cuánto llegó'))
        else await api.rechazarDeposito(d.id, motivo)
        alResolver()
      }}
    />
  )
}

function Deposito({ deposito: d, api, alResolver }) {
  return (
    <li className="tarjeta">
      <div className="fila">
        <h3><a href={`#/admin/repartidores/${d.repartidor.id}`}>{d.repartidor.nombre}</a></h3>
        <Estado valor={d.estado}>{textoEstadoDeposito(d.estado)}</Estado>
      </div>
      <Datos filas={[
        ['Dice que pagó', formatoPesos(d.montoDeclaradoCentavos)], ['Se contó', d.montoAprobadoCentavos && formatoPesos(d.montoAprobadoCentavos)],
        ['Método', textoMetodo(d.metodo)], ['Folio', d.folio], ['Concepto', d.concepto], ['Enviado', formatoFechaHora(d.creadoEn)], ['Motivo', d.motivoRechazo],
      ]} />
      <Fotos fotos={d.fotos} api={api} />
      {d.estado === 'PENDIENTE' && <Revisar deposito={d} api={api} alResolver={alResolver} />}
    </li>
  )
}

/** Comprobantes con que los repartidores pagan lo que deben. Las fichas en tienda se cuentan solas y no salen aquí. */
export default function DepositosAdmin({ api }) {
  const consulta = useConsulta(api.obtenerDepositos)
  return (
    <ConConsulta consulta={consulta}>
      {({ pendientes, resueltos }) => (
        <>
          <p className="nota">Antes de contar un pago, confirma en el banco que llegó. La cuenta donde depositan se captura en Reglas.</p>
          {pendientes.length === 0 && <Vacio icono="cortes">No hay comprobantes por revisar.</Vacio>}
          <ul className="lista rejilla">
            {pendientes.map((d) => <Deposito key={d.id} deposito={d} api={api} alResolver={consulta.recargar} />)}
          </ul>
          {resueltos.length > 0 && (
            <section className="contenido" aria-labelledby="depositos-resueltos">
              <h2 id="depositos-resueltos">Ya revisados</h2>
              <ul className="lista rejilla">{resueltos.map((d) => <Deposito key={d.id} deposito={d} api={api} />)}</ul>
            </section>
          )}
        </>
      )}
    </ConConsulta>
  )
}
