import { useCallback, useRef, useState } from 'react'
import { catalogo } from '../../cliente/api.js'
import { claveDe, paraServidor, subtotalCentavos } from '../../cliente/carrito.js'
import { irAPagar } from '../../cliente/pago.js'
import { leerPropina, SIN_PROPINA } from '../../cliente/propina.js'
import { leerReceptor } from '../../cliente/receptor.js'
import { saldoAplicable } from '../../cliente/saldo.js'
import Aviso from '../../componentes/Aviso.jsx'
import BarraAccion from '../../componentes/BarraAccion.jsx'
import Campo from '../../componentes/Campo.jsx'
import CargosApp from '../../componentes/CargosApp.jsx'
import Icono from '../../componentes/Icono.jsx'
import MontoProductos from '../../componentes/MontoProductos.jsx'
import Opciones from '../../componentes/Opciones.jsx'
import TotalConSaldo from '../../componentes/TotalConSaldo.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoHora, formatoPesos } from '../../formato.js'
import { nuevoIdRegistro } from '../../restaurante/registro.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { INICIO_CLIENTE, reemplazarRuta } from '../../rutas.js'
import EstadoConsulta from '../restaurante/EstadoConsulta.jsx'
import { useAccion } from '../useAccion.js'
import VerificarTelefono from '../VerificarTelefono.jsx'
import ComoRecibir from './ComoRecibir.jsx'
import Cuando from './Cuando.jsx'
import Cupon from './Cupon.jsx'
import FormularioDireccion from './FormularioDireccion.jsx'
import Propina from './Propina.jsx'
import QuienRecibe from './QuienRecibe.jsx'
import SiSeAgota from './SiSeAgota.jsx'

const MAX_NOTAS = 300 // el mismo límite del servidor

function Montos({ cotizacion: c, carrito, recoge, propinaCentavos, prioridadCentavos, cupon, programadoPara, totalCentavos, saldoUsadoCentavos }) {
  return (
    <section className="tarjeta" aria-label="Total">
      <ul className="lista">
        {carrito.productos.map((p) => (
          <li key={claveDe(p)}>
            {p.cantidad} × {p.nombre} <Opciones opciones={p.opciones} />
            {p.notas.trim() && <span className="nota nota-producto">{p.notas}</span>}
          </li>
        ))}
      </ul>
      {c.montoComidaCentavos !== subtotalCentavos(carrito) && (
        <Aviso role="status">Cambió el precio de un producto. Este es el total actualizado.</Aviso>
      )}
      {programadoPara && <p><strong>Entrega:</strong> hoy a las {formatoHora(programadoPara)}</p>}
      <dl className="montos">
        <MontoProductos {...c} />
        {!recoge && (
          <>
            <dt>Envío</dt>
            <dd>{formatoPesos(c.tarifaClienteCentavos)}</dd>
          </>
        )}
        <CargosApp
          cuotaServicioCentavos={c.cuotaServicioCentavos}
          cargoPrioridadCentavos={prioridadCentavos}
          propinaCentavos={propinaCentavos}
          descuentoCuponCentavos={c.descuentoCuponCentavos}
          cupon={cupon}
        />
        <TotalConSaldo totalCentavos={totalCentavos} saldoUsadoCentavos={saldoUsadoCentavos} porPagar="Pagas" />
      </dl>
    </section>
  )
}

/**
 * Dirección, prioridad, pago, propina, cupón, saldo y total. Los montos son los del servidor, que al pedir vuelve a revisar el total.
 * Al recoger en el local no hay dirección, hora, prioridad ni propina, y solo se paga con tarjeta.
 * @param negocio el del catálogo. @param direcciones puede estar vacía si recoge
 */
function Formulario({ api, carrito, vaciar, negocio, recoge, cambiarTipo, direcciones, agregarDireccion }) {
  const [elegida, setElegida] = useState(null)
  const [metodo, setMetodo] = useState('EFECTIVO')
  const [propina, setPropina] = useState(SIN_PROPINA)
  const [prioridad, setPrioridad] = useState(false)
  const [cupon, setCupon] = useState(null)
  const [conSaldo, setConSaldo] = useState(true)
  const [hora, setHora] = useState(null) // null: lo antes posible
  const [receptor, setReceptor] = useState(null) // null: lo recibe el cliente
  const [mayorDeEdad, setMayorDeEdad] = useState(false) // solo cuenta si el pedido lleva alcohol
  const [quitarAgotados, setQuitarAgotados] = useState(false) // solo cuenta si hay más de un producto
  const notas = useRef(null)
  const { ocupado, error, ejecutar } = useAccion()
  // Sin una respuesta clara, el pedido pudo guardarse. Solo se puede repetir el mismo envío, que no duplica.
  const [pendiente, setPendiente] = useState(null)

  // Sin elegir, o si se borró la elegida, se usa la predeterminada: viene primero.
  const direccionId = recoge ? null : (direcciones.find((d) => d.id === elegida) ?? direcciones[0]).id
  const entrega = recoge ? { tipoEntrega: 'RECOGER' } : { direccionId }
  const solicitud = JSON.stringify({ restauranteId: carrito.negocio.id, ...entrega, productos: paraServidor(carrito), ...(cupon && { cupon }) })
  const consulta = useConsulta(useCallback(() => api.cotizar(JSON.parse(solicitud)), [api, solicitud]))
  // Se verifica una vez, antes del primer pedido. Si no se pudo consultar, el servidor lo dice al pedir.
  const perfil = useConsulta(api.obtenerPerfil)
  const [pideTelefono, setPideTelefono] = useState(false)
  const faltaTelefono = pideTelefono || perfil.datos?.telefono === null
  const cotizacion = consulta.error ? undefined : consulta.datos
  const sinEfectivo = cotizacion?.motivoSinEfectivo ?? null
  const elegido = sinEfectivo ? 'TARJETA' : metodo
  const metodoPago = cotizacion?.tarjetaDisponible ? elegido : 'EFECTIVO'
  const puedePagar = metodoPago === 'TARJETA' || sinEfectivo === null
  const eligeReceptor = metodoPago === 'TARJETA' && !recoge
  const { centavos: propinaCentavos = 0, error: errorPropina } = leerPropina(recoge ? SIN_PROPINA : propina, cotizacion?.maxPropinaCentavos)
  const cargoPrioridadCentavos = cotizacion?.cargoPrioridadCentavos ?? 0 // 0: no se ofrece
  const conPrioridad = prioridad && cargoPrioridadCentavos > 0
  const prioridadCentavos = conPrioridad ? cargoPrioridadCentavos : 0
  const errorCupon = cupon === null ? null : (cotizacion?.errorCupon ?? null)
  const totalCentavos = cotizacion && cotizacion.totalCentavos + propinaCentavos + prioridadCentavos
  const saldoPosible = cotizacion ? saldoAplicable(cotizacion, { totalCentavos, metodoPago }) : 0
  const saldoUsadoCentavos = conSaldo ? saldoPosible : 0
  const porPagarCentavos = cotizacion && totalCentavos - saldoUsadoCentavos
  const horas = cotizacion?.horasParaProgramar ?? []
  // Por qué no se puede pedir para ahora mismo, o null.
  const impedimento = cotizacion?.abierto === false ? 'El negocio está cerrado ahora' : (cotizacion?.avisoHorario ?? null)
  // Si ahora no se puede, o si la elegida ya pasó: la primera que se puede.
  const programadoPara = horas.length === 0 || (hora === null && impedimento === null) ? null : horas.includes(hora) ? hora : horas[0]
  const faltaMinimo = cotizacion?.faltaMinimoCentavos ?? 0
  const requiereEdad = cotizacion?.requiereEdad === true
  const variosProductos = carrito.productos.length > 1
  const fijo = ocupado || pendiente !== null

  async function pedir() {
    const datos = pendiente ?? {
      ...JSON.parse(solicitud), metodoPago, propinaCentavos, prioridad: conPrioridad, ...(programadoPara && { programadoPara }), ...(requiereEdad && { mayorDeEdad }),
      ...(variosProductos && { quitarAgotados }),
      ...(eligeReceptor && receptor && { receptor: leerReceptor(receptor) }), usarSaldo: conSaldo, totalCentavos: porPagarCentavos, notas: notas.current.value.trim(), idRegistro: nuevoIdRegistro(),
    }
    let respuesta
    try {
      respuesta = await api.crearPedido(datos)
    } catch (e) {
      if (e.tipo === 'PETICION') {
        // El servidor dijo que no quedó en pie: se puede corregir, y se enviará con otro idRegistro.
        setPendiente(null)
        if (e.datos?.faltaTelefono) setPideTelefono(true)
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
  const textoBoton = cotizacion ? `${textoPedir} ${formatoPesos(porPagarCentavos)}` : textoPedir
  const puedePedir = pendiente !== null || (!faltaTelefono && ((cotizacion && impedimento === null) || programadoPara !== null) && puedePagar && (!requiereEdad || mayorDeEdad) && faltaMinimo === 0 && !errorPropina && !errorCupon && !consulta.cargando)

  return (
    <>
      <a className="volver" href="#/c/carrito"><Icono nombre="volver" />Volver al carrito</a>
      {negocio?.recoger && <ComoRecibir valor={recoge ? 'RECOGER' : 'ENVIO'} alCambiar={cambiarTipo} disabled={fijo} />}
      {recoge ? (
        <section className="tarjeta" aria-labelledby="titulo-local">
          <h2 id="titulo-local">¿Dónde lo recoges?</h2>
          <p><strong>{negocio.nombre}</strong><br />{negocio.direccion}</p>
          <p className="nota">Te avisamos cuando esté listo. Para entregártelo te piden tu clave.</p>
        </section>
      ) : (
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
      )}
      {horas.length > 0 && <Cuando horas={horas} impedimento={impedimento} valor={programadoPara} alCambiar={setHora} disabled={fijo} />}
      {cargoPrioridadCentavos > 0 && (
        <section className="tarjeta" aria-labelledby="titulo-prioridad">
          <h2 id="titulo-prioridad">¿Tienes prisa?</h2>
          <fieldset className="opciones-lista" aria-labelledby="titulo-prioridad" disabled={fijo}>
            <label>
              <input type="checkbox" name="prioridad" checked={prioridad} onChange={(e) => setPrioridad(e.target.checked)} />
              <span className="crece"><strong>Entrega prioritaria</strong><br />Tu pedido sale primero en la lista de los repartidores. Todo es para quien te lo lleve.</span>
              <span>+{formatoPesos(cargoPrioridadCentavos)}</span>
            </label>
          </fieldset>
        </section>
      )}
      <section className="tarjeta" aria-labelledby="titulo-pago">
        <h2 id="titulo-pago">¿Cómo pagas?</h2>
        <fieldset className="opciones-lista" aria-labelledby="titulo-pago" disabled={fijo}>
          {!recoge && (
            <label>
              <input type="radio" name="metodo" checked={metodoPago === 'EFECTIVO' && !sinEfectivo} disabled={sinEfectivo !== null} onChange={() => setMetodo('EFECTIVO')} />
              <span>Efectivo al recibir</span>
            </label>
          )}
          {cotizacion?.tarjetaDisponible && (
            <label>
              <input type="radio" name="metodo" checked={metodoPago === 'TARJETA'} onChange={() => setMetodo('TARJETA')} />
              <span>Tarjeta, ahora</span>
            </label>
          )}
        </fieldset>
        {sinEfectivo && !recoge && <Aviso>{sinEfectivo}.{cotizacion.tarjetaDisponible ? ' Puedes pagar con tarjeta.' : ''}</Aviso>}
        {recoge && (
          <p className="nota">Al recoger en el local solo se paga con tarjeta. El negocio te lo guarda 60 minutos desde que esté listo. Si no pasas por él, tu pago no se devuelve.</p>
        )}
        {metodoPago === 'TARJETA' && !recoge && (
          <p className="nota">Si el repartidor llega y nadie recibe el pedido, tu pago no se devuelve. Si no te llega por otra causa, te lo devolvemos completo.</p>
        )}
        {metodoPago === 'TARJETA' && cotizacion && (
          <p className="nota">Cancelar es gratis hasta que el negocio acepta. Después pagas {cotizacion.cargoCancelacionPorcentaje}% de los productos y la cuota de servicio{recoge ? ', y solo se puede hasta que esté listo' : '; si un repartidor ya lo tomó, también el envío. Cuando lo recoge ya no se puede cancelar'}.</p>
        )}
        <Campo id="notas" etiqueta="Notas del pedido (opcional)">
          <textarea id="notas" ref={notas} rows={2} maxLength={MAX_NOTAS} disabled={fijo} placeholder={recoge ? 'Sin cubiertos, gracias…' : 'Toca el timbre, necesito cambio de $500…'} />
        </Campo>
      </section>
      {variosProductos && <SiSeAgota valor={quitarAgotados} alCambiar={setQuitarAgotados} conTarjeta={metodoPago === 'TARJETA'} disabled={fijo} />}
      {eligeReceptor && <QuienRecibe valor={receptor} alCambiar={setReceptor} disabled={fijo} />}
      {!recoge && <Propina valor={propina} alCambiar={setPropina} error={errorPropina} disabled={fijo} />}
      <Cupon codigo={cupon} alCambiar={setCupon} descuentoCentavos={cotizacion?.descuentoCuponCentavos ?? 0} error={errorCupon} disabled={fijo} />
      {saldoPosible > 0 && (
        <section className="tarjeta" aria-labelledby="titulo-saldo">
          <h2 id="titulo-saldo">Tu saldo a favor</h2>
          <fieldset className="opciones-lista" aria-labelledby="titulo-saldo" disabled={fijo}>
            <label>
              <input type="checkbox" name="saldo" checked={conSaldo} onChange={(e) => setConSaldo(e.target.checked)} />
              <span className="crece"><strong>Usarlo en este pedido</strong><br />Tienes {formatoPesos(cotizacion.saldoCentavos)}. Lo que no uses se queda en tu cuenta.</span>
              <span>{formatoPesos(-saldoPosible)}</span>
            </label>
          </fieldset>
          {metodoPago === 'TARJETA' && saldoPosible < cotizacion.saldoCentavos && (
            <p className="nota">Con tarjeta se cobran al menos {formatoPesos(cotizacion.minimoTarjetaCentavos)}.</p>
          )}
        </section>
      )}
      {requiereEdad && (
        <section className="tarjeta" aria-labelledby="titulo-edad">
          <h2 id="titulo-edad">Tu pedido lleva alcohol</h2>
          <fieldset className="opciones-lista" aria-labelledby="titulo-edad" disabled={fijo}>
            <label>
              <input type="checkbox" name="mayor" checked={mayorDeEdad} onChange={(e) => setMayorDeEdad(e.target.checked)} />
              <span>Soy mayor de 18 años</span>
            </label>
          </fieldset>
          <p className="nota">Quien lo reciba debe mostrar una identificación. Si es menor de edad o no la trae, no se entrega{metodoPago === 'TARJETA' ? ' y tu pago puede no devolverse' : ''}.</p>
        </section>
      )}
      <EstadoConsulta consulta={consulta} />
      {cotizacion && (
        <Montos
          cotizacion={cotizacion} carrito={carrito} recoge={recoge} propinaCentavos={propinaCentavos} prioridadCentavos={prioridadCentavos}
          cupon={cupon} programadoPara={programadoPara} totalCentavos={totalCentavos} saldoUsadoCentavos={saldoUsadoCentavos}
        />
      )}
      {cotizacion?.abierto === false && programadoPara === null && <Aviso>El negocio está cerrado. Tu carrito sigue guardado para cuando abra.</Aviso>}
      {cotizacion?.abierto && cotizacion.avisoHorario && programadoPara === null && (
        <Aviso>{cotizacion.avisoHorario}. <a href="#/c/carrito">Quítalo de tu carrito</a> para pedir lo demás.</Aviso>
      )}
      {faltaTelefono && pendiente === null && (
        <VerificarTelefono
          motivo="Solo falta comprobar tu teléfono. Es una sola vez: lo usan el negocio y el repartidor si necesitan llamarte."
          pedirCodigo={api.pedirCodigoTelefono}
          verificar={api.verificarTelefono}
          alTerminar={() => {
            setPideTelefono(false)
            perfil.recargar()
            consulta.recargar()
          }}
        />
      )}
      <BarraAccion>
        {faltaTelefono && pendiente === null && <Aviso>Para pedir, primero verifica tu teléfono.</Aviso>}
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
  const negocioId = carrito.negocio?.id ?? null
  const consultaNegocio = useConsulta(useCallback(async () => (negocioId === null ? null : catalogo.obtenerNegocio(negocioId)), [negocioId]))
  const [agregando, setAgregando] = useState(false)
  const [tipo, setTipo] = useState('ENVIO')
  const direcciones = consulta.datos
  const negocio = consultaNegocio.datos // si falla, se sigue como siempre: a domicilio
  const recoge = tipo === 'RECOGER' && negocio?.recoger === true

  if (carrito.negocio === null) {
    return <Vacio icono="carrito">Tu carrito está vacío. <a href={INICIO_CLIENTE}>Ver negocios</a></Vacio>
  }
  if (direcciones === undefined) return <EstadoConsulta consulta={consulta} />
  if (!negocio && !consultaNegocio.error) return <EstadoConsulta consulta={consultaNegocio} />
  if (!recoge && (agregando || direcciones.length === 0)) {
    return (
      <>
        {negocio?.recoger && !agregando && <ComoRecibir valor="ENVIO" alCambiar={setTipo} />}
        <FormularioDireccion
          guardar={async (datos) => {
            // Predeterminada: así viene primero y queda elegida.
            await api.crearDireccion({ ...datos, predeterminada: true })
            setAgregando(false)
            consulta.recargar()
          }}
          alCancelar={direcciones.length > 0 ? () => setAgregando(false) : undefined}
        />
      </>
    )
  }
  return (
    <Formulario
      api={api} carrito={carrito} vaciar={vaciar} negocio={negocio} recoge={recoge} cambiarTipo={setTipo}
      direcciones={direcciones} agregarDireccion={() => setAgregando(true)}
    />
  )
}
