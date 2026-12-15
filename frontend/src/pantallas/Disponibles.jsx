import { useCallback, useEffect, useState } from 'react'
import { EVENTO_PEDIDO_NUEVO } from '../avisos.js'
import Aviso from '../componentes/Aviso.jsx'
import TarjetaPedido from '../componentes/TarjetaPedido.jsx'
import Vacio from '../componentes/Vacio.jsx'
import { formatoHora, formatoPesos } from '../formato.js'
import { gananciaPedido, notaCobroMenor, notaGanancia, notaPago, pagoAlRestaurante } from '../repartidor/reglas.js'
import { irA } from '../rutas.js'
import { EVENTO_DISPONIBLES } from '../tiempoReal.js'
import { useAccion } from './useAccion.js'

const SIN_SENAL = 'Para ver y tomar pedidos nuevos necesitas señal.'

/** @param disponible undefined mientras no se sabe. La lista se quita al dejar de estarlo. */
export default function Disponibles({ disponible, ...resto }) {
  if (disponible) return <Lista {...resto} />
  if (resto.estado.sinConexion) return <p className="nota">{SIN_SENAL}</p>
  return disponible === false ? <Vacio icono="disponibles">Actívate para ver los pedidos.</Vacio> : null
}

function Lista({ estado, acciones, sinSesion }) {
  const [pedidos, setPedidos] = useState(null)
  const [errorCarga, setErrorCarga] = useState(null)
  const { ocupado, error, ejecutar } = useAccion()
  const { sinConexion } = estado

  const cargar = useCallback(
    () =>
      acciones.obtenerDisponibles().then(
        (lista) => {
          setPedidos(lista)
          setErrorCarga(null)
        },
        (e) => setErrorCarga(e.message),
      ),
    [acciones],
  )

  // Al abrir la pantalla, al recuperar señal y al volver a entrar.
  useEffect(() => {
    if (!sinConexion && !sinSesion) cargar()
  }, [sinConexion, sinSesion, cargar])

  useEffect(() => {
    const eventos = [EVENTO_PEDIDO_NUEVO, EVENTO_DISPONIBLES]
    eventos.forEach((e) => window.addEventListener(e, cargar))
    return () => eventos.forEach((e) => window.removeEventListener(e, cargar))
  }, [cargar])

  async function tomar(pedidoId) {
    if (await ejecutar(() => acciones.tomarPedido(pedidoId))) irA('#/pedidos')
  }

  return (
    <>
      {sinConexion && <p className="nota">{SIN_SENAL}</p>}
      {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
      {errorCarga && !sinConexion && <Aviso tipo="error" role="alert">{errorCarga}</Aviso>}
      <button type="button" className="boton boton-secundario" disabled={sinConexion} onClick={cargar}>
        Actualizar lista
      </button>

      {pedidos?.length === 0 && <Vacio icono="disponibles">No hay pedidos disponibles por ahora.</Vacio>}
      {pedidos?.map((p) => (
        <TarjetaPedido
          key={p.id}
          id={p.id}
          insignia={p.cargoPrioridadCentavos > 0 ? 'Prioritario' : undefined}
          origen={`Recoger en ${p.restaurante.nombre}, ${p.restaurante.direccion}`}
          destino={`Entregar en ${p.clienteDireccion} (${p.distanciaKm} km)`}
          etiquetaMonto="Tu ganancia"
          monto={formatoPesos(gananciaPedido(p))}
        >
          <p className="fila">
            <span className="nota">Pagas al negocio</span>
            <strong>{formatoPesos(pagoAlRestaurante(p))}</strong>
          </p>
          {p.programadoPara && <p><strong>Entregar a las {formatoHora(p.programadoPara)}</strong></p>}
          {p.listoEn && <p><strong>Ya está listo</strong></p>}
          {p.requiereEdad && <p><strong>Lleva alcohol: pide una identificación al entregarlo</strong></p>}
          {notaGanancia(p) && <p className="nota">{notaGanancia(p)}</p>}
          {notaCobroMenor(p) && <p className="nota">{notaCobroMenor(p)}</p>}
          {notaPago(p) && <p className="nota">{notaPago(p)}</p>}
          {p.alcanzaCapital === false && <p className="nota">No te alcanza tu capital para pagar los productos.</p>}
          {p.bloqueadoPorDeuda && <p className="nota">Llegaste al límite de lo que puedes deber a Pedimo. <a href="#/cierre">Paga en Tu dinero</a> para tomarlo.</p>}
          <button type="button" className="boton" disabled={ocupado || sinConexion || p.alcanzaCapital === false || p.bloqueadoPorDeuda === true} onClick={() => tomar(p.id)}>
            Tomar pedido {p.id}
          </button>
        </TarjetaPedido>
      ))}
    </>
  )
}
