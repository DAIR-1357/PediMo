import { useCallback, useRef, useState } from 'react'
import { paraServidor, subtotalCentavos } from '../../cliente/carrito.js'
import { irAPagar } from '../../cliente/pago.js'
import { leerPropina, SIN_PROPINA } from '../../cliente/propina.js'
import Aviso from '../../componentes/Aviso.jsx'
import BarraAccion from '../../componentes/BarraAccion.jsx'
import Campo from '../../componentes/Campo.jsx'
import CargosApp from '../../componentes/CargosApp.jsx'
import Icono from '../../componentes/Icono.jsx'
import MontoProductos from '../../componentes/MontoProductos.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { nuevoIdRegistro } from '../../restaurante/registro.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { INICIO_CLIENTE, reemplazarRuta } from '../../rutas.js'
import EstadoConsulta from '../restaurante/EstadoConsulta.jsx'
import { useAccion } from '../useAccion.js'
import FormularioDireccion from './FormularioDireccion.jsx'
import Propina from './Propina.jsx'

const MAX_NOTAS = 300 // el mismo límite del servidor

function Montos({ cotizacion: c, carrito, propinaCentavos }) {
  return (
    <section className="tarjeta" aria-label="Total">
      <ul className="lista">
        {carrito.productos.map((p) => (
          <li key={p.id}>
            {p.cantidad} × {p.nombre}
            {p.notas.trim() && <span className="nota nota-producto">{p.notas}</span>}
          </li>
        ))}
      </ul>
      {c.montoComidaCentavos !== subtotalCentavos(carrito) && (
        <Aviso role="status">Cambió el precio de un producto. Este es el total actualizado.</Aviso>
      )}
      <dl className="montos">
        <MontoProductos {...c} />
        <dt>Envío</dt>
        <dd>{formatoPesos(c.tarifaClienteCentavos)}</dd>
        <CargosApp cuotaServicioCentavos={c.cuotaServicioCentavos} propinaCentavos={propinaCentavos} />
        <dt className="monto-principal">Total</dt>
        <dd className="monto-principal">{formatoPesos(c.totalCentavos + propinaCentavos)}</dd>
      </dl>
    </section>
  )
}

/** Dirección, propina, pago y total. Los montos son los del servidor, que al pedir vuelve a revisar el total. */
function Formulario({ api, carrito, vaciar, direcciones, agregarDireccion }) {
  const [elegida, setElegida] = useState(null)
  const [metodo, setMetodo] = useState('EFECTIVO')
  const [propina, setPropina] = useState(SIN_PROPINA)
  const notas = useRef(null)
  const { ocupado, error, ejecutar } = useAccion()
  // Sin una respuesta clara, el pedido pudo guardarse. Solo se puede repetir el mismo envío, que no duplica.
  const [pendiente, setPendiente] = useState(null)

  // Sin elegir, o si se borró la elegida, se usa la predeterminada: viene primero.
  const direccionId = (direcciones.find((d) => d.id === elegida) ?? direcciones[0]).id
  const solicitud = JSON.stringify({ restauranteId: carrito.negocio.id, direccionId, productos: paraServidor(carrito) })
  const consulta = useConsulta(useCallback(() => api.cotizar(JSON.parse(solicitud)), [api, solicitud]))
  const cotizacion = consulta.error ? undefined : consulta.datos
  const sinEfectivo = cotizacion?.motivoSinEfectivo ?? null
  const elegido = sinEfectivo ? 'TARJETA' : metodo
  const metodoPago = cotizacion?.tarjetaDisponible ? elegido : 'EFECTIVO'
  const puedePagar = metodoPago === 'TARJETA' || sinEfectivo === null
  const { centavos: propinaCentavos = 0, error: errorPropina } = leerPropina(propina, cotizacion?.maxPropinaCentavos)
  const totalCentavos = cotizacion && cotizacion.totalCentavos + propinaCentavos
  const faltaMinimo = cotizacion?.faltaMinimoCentavos ?? 0
  const fijo = ocupado || pendiente !== null

  async function pedir() {
    const datos = pendiente ?? {
      ...JSON.parse(solicitud), metodoPago, propinaCentavos, totalCentavos, notas: notas.current.value.trim(), idRegistro: nuevoIdRegistro(),
    }
    let respuesta
    try {
      respuesta = await api.crearPedido(datos)
    } catch (e) {
      if (e.tipo === 'PETICION') {
        // El servidor dijo que no quedó en pie: se puede corregir, y se enviará con otro idRegistro.
        setPendiente(null)
        consulta.recargar()
      } else setPendiente(datos)
      throw e
    }
    const { pedido, urlPago } = respuesta
    vaciar()
    reemplazarRuta(`#/c/pedido/${pedido.id}`)
    if (urlPago) irAPagar(pedido.id, urlPago) // "Atrás" regresa al pedido
  }

  const textoPedir = metodoPago === 'TARJETA' ? 'Pedir y pagar' : 'Pedir'
  const textoBoton = cotizacion ? `${textoPedir} ${formatoPesos(totalCentavos)}` : textoPedir
  const puedePedir = pendiente !== null || (cotizacion?.abierto === true && puedePagar && faltaMinimo === 0 && !errorPropina && !consulta.cargando)

  return (
    <>
      <a className="volver" href="#/c/carrito"><Icono nombre="volver" />Volver al carrito</a>
      <section className="tarjeta" aria-labelledby="titulo-entrega">
        <h2 id="titulo-entrega">¿Dónde lo entregamos?</h2>
        <fieldset className="opciones-lista" aria-labelledby="titulo-entrega" disabled={fijo}>
          {direcciones.map((d) => (
            <label key={d.id}>
              <input type="radio" name="direccion" checked={d.id === direccionId} onChange={() => setElegida(d.id)} />
              <span><strong>{d.etiqueta}</strong><br />{d.direccion}</span>
            </label>
          ))}
        </fieldset>
        <button type="button" className="boton boton-secundario" disabled={fijo} onClick={agregarDireccion}>Usar otra dirección</button>
      </section>
      <section className="tarjeta" aria-labelledby="titulo-pago">
        <h2 id="titulo-pago">¿Cómo pagas?</h2>
        <fieldset className="opciones-lista" aria-labelledby="titulo-pago" disabled={fijo}>
          <label>
            <input type="radio" name="metodo" checked={metodoPago === 'EFECTIVO' && !sinEfectivo} disabled={sinEfectivo !== null} onChange={() => setMetodo('EFECTIVO')} />
            <span>Efectivo al recibir</span>
          </label>
          {cotizacion?.tarjetaDisponible && (
            <label>
              <input type="radio" name="metodo" checked={metodoPago === 'TARJETA'} onChange={() => setMetodo('TARJETA')} />
              <span>Tarjeta, ahora</span>
            </label>
          )}
        </fieldset>
        {sinEfectivo && <Aviso>{sinEfectivo}.{cotizacion.tarjetaDisponible ? ' Puedes pagar con tarjeta.' : ''}</Aviso>}
        {metodoPago === 'TARJETA' && (
          <p className="nota">Si el repartidor llega y nadie recibe el pedido, tu pago no se devuelve. Si no te llega por otra causa, te lo devolvemos completo.</p>
        )}
        <Campo id="notas" etiqueta="Notas del pedido (opcional)">
          <textarea id="notas" ref={notas} rows={2} maxLength={MAX_NOTAS} disabled={fijo} placeholder="Toca el timbre, necesito cambio de $500…" />
        </Campo>
      </section>
      <Propina valor={propina} alCambiar={setPropina} error={errorPropina} disabled={fijo} />
      <EstadoConsulta consulta={consulta} />
      {cotizacion && <Montos cotizacion={cotizacion} carrito={carrito} propinaCentavos={propinaCentavos} />}
      {cotizacion?.abierto === false && <Aviso>El negocio está cerrado. Tu carrito sigue guardado para cuando abra.</Aviso>}
      <BarraAccion>
        {faltaMinimo > 0 && (
          <Aviso>
            Te faltan {formatoPesos(faltaMinimo)} en productos para el pedido mínimo. <a href={`#/c/negocio/${carrito.negocio.id}`}>Agregar más</a>
          </Aviso>
        )}
        {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
        {pendiente !== null && !ocupado && (
          <p>No sabemos si tu pedido llegó. Vuelve a intentar: no se duplica. También puedes revisar <a href="#/c/pedidos">tus pedidos</a>.</p>
        )}
        <button type="button" className="boton" disabled={ocupado || !puedePedir} onClick={() => ejecutar(pedir)}>
          {ocupado ? 'Enviando…' : pendiente !== null ? 'Intentar de nuevo' : textoBoton}
        </button>
      </BarraAccion>
    </>
  )
}

export default function Confirmar({ api, carrito, vaciar }) {
  const consulta = useConsulta(api.obtenerDirecciones)
  const [agregando, setAgregando] = useState(false)
  const direcciones = consulta.datos

  if (carrito.negocio === null) {
    return <Vacio icono="carrito">Tu carrito está vacío. <a href={INICIO_CLIENTE}>Ver negocios</a></Vacio>
  }
  if (direcciones === undefined) return <EstadoConsulta consulta={consulta} />
  if (agregando || direcciones.length === 0) {
    return (
      <FormularioDireccion
        guardar={async (datos) => {
          // Predeterminada: así viene primero y queda elegida.
          await api.crearDireccion({ ...datos, predeterminada: true })
          setAgregando(false)
          consulta.recargar()
        }}
        alCancelar={direcciones.length > 0 ? () => setAgregando(false) : undefined}
      />
    )
  }
  return <Formulario api={api} carrito={carrito} vaciar={vaciar} direcciones={direcciones} agregarDireccion={() => setAgregando(true)} />
}
