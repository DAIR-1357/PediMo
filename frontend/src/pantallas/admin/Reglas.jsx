import { useState } from 'react'
import { camposImpuestos, camposParametros, prepararImpuestos, prepararParametros, soloCambios, textoRetencion } from '../../admin/datos.js'
import { formatoPesos } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Boton from './Boton.jsx'
import ConConsulta from './ConConsulta.jsx'
import DatosDeposito from './DatosDeposito.jsx'
import SeguroAdmin from './SeguroAdmin.jsx'
import FormularioDatos from './FormularioDatos.jsx'

/** Reglas que se ven y se editan juntas. @param children cómo se muestran. @param preparar lo escrito a lo que espera el servidor */
function Seccion({ titulo, campos, preparar, guardar, children }) {
  const [editando, setEditando] = useState(false)
  return (
    <section className="tarjeta" aria-label={titulo}>
      <h2>{titulo}</h2>
      {editando ? (
        <FormularioDatos
          campos={campos}
          textoGuardar="Guardar reglas"
          alCancelar={() => setEditando(false)}
          alGuardar={async (valores) => {
            await guardar(preparar(valores))
            setEditando(false)
          }}
        />
      ) : (
        <>
          {children}
          <Boton onClick={() => setEditando(true)}>Editar {titulo === 'Impuestos' ? 'impuestos' : 'reglas'}</Boton>
        </>
      )}
    </section>
  )
}

/** Las de los pedidos aplican a los nuevos. */
function ReglasPedidos({ api }) {
  const consulta = useConsulta(api.obtenerParametros)

  return (
    <ConConsulta consulta={consulta}>
      {(p) => {
        const guardar = async (nuevas) => {
          await api.guardarParametros(soloCambios(p, nuevas))
          consulta.recargar()
        }
        return (
          <>
            <Seccion titulo="Pedidos de la app" campos={camposParametros(p)} preparar={prepararParametros} guardar={guardar}>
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
                <dt>Lo que se cubre al negocio si nadie toma su pedido</dt>
                <dd>{p.compensacionPorcentaje > 0 ? `${p.compensacionPorcentaje}% de los productos` : 'Nada'}</dd>
                <dt>Minutos para esperar a un cliente que no sale</dt>
                <dd>{p.minutosEsperaCliente}</dd>
                <dt>Aviso de pedido sin recoger</dt>
                <dd>{p.minutosSinRecoger} min</dd>
                <dt>Aviso de pedido sin entregar</dt>
                <dd>{p.minutosSinEntregar} min</dd>
                <dt>Selfie del repartidor</dt>
                <dd>{p.diasSelfie > 0 ? `Cada ${p.diasSelfie} días` : 'No se pide'}</dd>
                <dt>Venta de alcohol</dt>
                <dd>{p.ventaAlcohol ? 'En negocios autorizados' : 'Apagada'}</dd>
                <dt>Límite de deuda del repartidor</dt>
                <dd>{p.topeDeudaRepartidorCentavos > 0 ? formatoPesos(p.topeDeudaRepartidorCentavos) : 'Sin límite'}</dd>
                <dt>Meta semanal del repartidor</dt>
                <dd>{p.bonoMetaCentavos > 0 ? `${formatoPesos(p.bonoMetaCentavos)} por ${p.metaEntregas} entregas` : 'Apagada'}</dd>
                <dt>Bono por invitar a un repartidor</dt>
                <dd>{p.bonoReferidoCentavos > 0 ? `${formatoPesos(p.bonoReferidoCentavos)} por ${p.referidoEntregas} entregas en ${p.referidoDias} días` : 'Apagado'}</dd>
              </dl>
            </Seccion>
            <Seccion titulo="Impuestos" campos={camposImpuestos(p)} preparar={prepararImpuestos} guardar={guardar}>
              <dl className="montos">
                <dt>IVA de la comisión del negocio</dt>
                <dd>{p.cobrarIvaComision ? `Se suma ${p.ivaPorcentaje}%` : 'No se cobra'}</dd>
                <dt>Se retiene con RFC</dt>
                <dd>{textoRetencion(p, 'ConRfc')}</dd>
                <dt>Se retiene sin RFC</dt>
                <dd>{textoRetencion(p, 'SinRfc')}</dd>
              </dl>
              <p className="nota">Los cambios aplican a los cortes desde el siguiente lunes. Confirma las tasas con tu contador antes de encenderlos.</p>
            </Seccion>
          </>
        )
      }}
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
