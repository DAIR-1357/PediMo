import { useState } from 'react'
import { camposParametros, prepararParametros, soloCambios } from '../../admin/datos.js'
import { formatoPesos } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'
import DatosDeposito from './DatosDeposito.jsx'
import SeguroAdmin from './SeguroAdmin.jsx'
import FormularioDatos from './FormularioDatos.jsx'

/** Aplican a los pedidos nuevos. */
function ReglasPedidos({ api }) {
  const consulta = useConsulta(api.obtenerParametros)
  const [editando, setEditando] = useState(false)

  return (
    <ConConsulta consulta={consulta}>
      {(p) => (
        <section className="tarjeta" aria-label="Pedidos de la app">
          <h2>Pedidos de la app</h2>
          {editando ? (
            <FormularioDatos
              campos={camposParametros(p)}
              textoGuardar="Guardar reglas"
              alCancelar={() => setEditando(false)}
              alGuardar={async (valores) => {
                await api.guardarParametros(soloCambios(p, prepararParametros(valores)))
                setEditando(false)
                consulta.recargar()
              }}
            />
          ) : (
            <>
              <dl className="montos">
                <dt>Cuota de servicio</dt>
                <dd>{formatoPesos(p.cuotaServicioCentavos)}</dd>
                <dt>Entrega prioritaria</dt>
                <dd>{p.cargoPrioridadCentavos > 0 ? formatoPesos(p.cargoPrioridadCentavos) : 'No se ofrece'}</dd>
                <dt>Cargo por cancelar un pedido aceptado</dt>
                <dd>{p.cargoCancelacionPorcentaje}% de los productos</dd>
                <dt>Tope en efectivo para clientes nuevos</dt>
                <dd>{formatoPesos(p.topeEfectivoNuevoCentavos)}</dd>
                <dt>Pedidos recibidos para dejar de ser nuevo</dt>
                <dd>{p.pedidosParaConfianza}</dd>
                <dt>Minutos del negocio para aceptar</dt>
                <dd>{p.minutosRespuestaNegocio}</dd>
                <dt>Minutos para encontrar repartidor</dt>
                <dd>{p.minutosSinRepartidor}</dd>
                <dt>Minutos para esperar a un cliente que no sale</dt>
                <dd>{p.minutosEsperaCliente}</dd>
                <dt>Límite de deuda del repartidor</dt>
                <dd>{p.topeDeudaRepartidorCentavos > 0 ? formatoPesos(p.topeDeudaRepartidorCentavos) : 'Sin límite'}</dd>
                <dt>Meta semanal del repartidor</dt>
                <dd>{p.bonoMetaCentavos > 0 ? `${formatoPesos(p.bonoMetaCentavos)} por ${p.metaEntregas} entregas` : 'Apagada'}</dd>
                <dt>Bono por invitar a un repartidor</dt>
                <dd>{p.bonoReferidoCentavos > 0 ? `${formatoPesos(p.bonoReferidoCentavos)} por ${p.referidoEntregas} entregas en ${p.referidoDias} días` : 'Apagado'}</dd>
              </dl>
              <Boton onClick={() => setEditando(true)}>Editar reglas</Boton>
            </>
          )}
        </section>
      )}
    </ConConsulta>
  )
}

export default function Reglas({ api }) {
  return (
    <>
      <ReglasPedidos api={api} />
      <DatosDeposito api={api} />
      <SeguroAdmin api={api} />
    </>
  )
}
