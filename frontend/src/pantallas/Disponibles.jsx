import { useCallback, useEffect, useState } from 'react'
import { formatoPesos } from '../formato.js'
import { pagoAlRestaurante } from '../repartidor/reglas.js'
import { irA } from '../rutas.js'
import { useAccion } from './useAccion.js'

export default function Disponibles({ estado, acciones, sinSesion }) {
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

  async function tomar(pedidoId) {
    if (await ejecutar(() => acciones.tomarPedido(pedidoId))) irA('#/pedidos')
  }

  return (
    <>
      {sinConexion && <p className="nota">Para ver y tomar pedidos nuevos necesitas señal.</p>}
      {error && <p className="aviso aviso-error" role="alert">{error}</p>}
      {errorCarga && !sinConexion && <p className="aviso aviso-error" role="alert">{errorCarga}</p>}
      <button type="button" className="boton boton-secundario" disabled={sinConexion} onClick={cargar}>
        Actualizar lista
      </button>

      {pedidos?.length === 0 && <p className="vacio">No hay pedidos disponibles por ahora.</p>}
      {pedidos?.map((p) => (
        <article key={p.id} className="tarjeta">
          <h2>Pedido {p.id}</h2>
          <p>Recoger en {p.restaurante.nombre}, {p.restaurante.direccion}</p>
          <p>Entregar en {p.clienteDireccion} ({p.distanciaKm} km)</p>
          <dl className="montos">
            <dt>Pagas al negocio</dt>
            <dd>{formatoPesos(pagoAlRestaurante(p))}</dd>
            <dt>Tu ganancia</dt>
            <dd>{formatoPesos(p.pagoRepartidorCentavos)}</dd>
          </dl>
          {p.pagadoAnticipado && <p className="nota">Productos ya pagados: cobra solo el envío.</p>}
          <button type="button" className="boton" disabled={ocupado || sinConexion} onClick={() => tomar(p.id)}>
            Tomar pedido {p.id}
          </button>
        </article>
      ))}
    </>
  )
}
