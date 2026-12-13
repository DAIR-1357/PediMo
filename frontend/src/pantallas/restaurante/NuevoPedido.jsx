import { useState } from 'react'
import Aviso from '../../componentes/Aviso.jsx'
import BarraAccion from '../../componentes/BarraAccion.jsx'
import { diaLocal } from '../../cierre.js'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { nuevoIdRegistro, prepararRegistro } from '../../restaurante/registro.js'
import { formatoDia } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import { irA } from '../../rutas.js'
import { useAccion } from '../useAccion.js'
import EstadoConsulta from './EstadoConsulta.jsx'

const MAX_CANTIDAD = 100 // el mismo límite del servidor

function Producto({ producto, cantidad, alCambiar }) {
  return (
    <li className="fila">
      <span>
        {producto.nombre}
        <br />
        <span className="nota">{formatoPesos(producto.precioCentavos)}</span>
      </span>
      <span className="cantidad">
        <button
          type="button"
          className="boton boton-secundario"
          aria-label={`Quitar ${producto.nombre}`}
          disabled={cantidad === 0}
          onClick={() => alCambiar(cantidad - 1)}
        >
          −
        </button>
        <output aria-label={`Cantidad de ${producto.nombre}`}>{cantidad}</output>
        <button
          type="button"
          className="boton boton-secundario"
          aria-label={`Agregar ${producto.nombre}`}
          disabled={cantidad === MAX_CANTIDAD}
          onClick={() => alCambiar(cantidad + 1)}
        >
          +
        </button>
      </span>
    </li>
  )
}

function Confirmacion({ registro, montos, menu, api, alCorregir }) {
  const { ocupado, error, ejecutar } = useAccion()
  // Sin una respuesta clara, el pedido pudo guardarse. Solo se puede repetir el mismo envío, que no duplica:
  // corregirlo crearía otro pedido.
  const [incierto, setIncierto] = useState(false)

  const confirmar = () =>
    ejecutar(async () => {
      try {
        const pedido = await api.registrarPedido(registro)
        irA(`#/restaurante/pedidos/${pedido.id}`)
      } catch (e) {
        setIncierto(e.tipo !== 'PETICION')
        throw e
      }
    })

  return (
    <>
      <section className="tarjeta" aria-label="Confirmar pedido">
        <h2>Revisa el pedido</h2>
        <ul className="lista">
          {registro.productos.map((p) => (
            <li key={p.productoId}>{p.cantidad} × {menu.find((m) => m.id === p.productoId)?.nombre}</li>
          ))}
        </ul>
        <div>
          <p>{registro.clienteNombre}, {registro.clienteTelefono}</p>
          <p>{registro.clienteDireccion} ({registro.distanciaKm} km)</p>
          <p>{formatoDia(registro.dia)}</p>
        </div>
        <dl className="montos">
          <dt>Productos</dt>
          <dd>{formatoPesos(montos.montoComidaCentavos)}</dd>
          <dt>Envío</dt>
          <dd>{formatoPesos(montos.tarifaClienteCentavos)}</dd>
          <dt className="monto-principal">Total que paga el cliente</dt>
          <dd className="monto-principal">{formatoPesos(montos.totalClienteCentavos)}</dd>
          {/* null para un empleado. */}
          {montos.comisionRestauranteCentavos !== null && (
            <>
              <dt>Tu comisión al entregarse</dt>
              <dd>{formatoPesos(montos.comisionRestauranteCentavos)}</dd>
            </>
          )}
        </dl>
      </section>
      <BarraAccion>
        {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
        {incierto && (
          <Aviso>No sabemos si el pedido quedó registrado. Toca Confirmar otra vez: no se duplica.</Aviso>
        )}
        <div className="botones">
          <button type="button" className="boton boton-secundario" disabled={ocupado || incierto} onClick={alCorregir}>Corregir</button>
          <button type="button" className="boton" disabled={ocupado} onClick={confirmar}>Confirmar pedido</button>
        </div>
      </BarraAccion>
    </>
  )
}

export default function NuevoPedido({ api }) {
  const consulta = useConsulta(api.obtenerMenu)
  const menu = consulta.datos
  const [cantidades, setCantidades] = useState({})
  const [campos, setCampos] = useState(() => ({
    dia: diaLocal(new Date()),
    distanciaKm: '',
    clienteNombre: '',
    clienteTelefono: '',
    clienteDireccion: '',
  }))
  const [revision, setRevision] = useState(null)
  const { ocupado, error, ejecutar } = useAccion()

  if (revision) return <Confirmacion {...revision} api={api} alCorregir={() => setRevision(null)} />

  function revisar(evento) {
    evento.preventDefault()
    ejecutar(async () => {
      const registro = prepararRegistro(campos, cantidades, nuevoIdRegistro())
      setRevision({ registro, menu, montos: await api.cotizar(registro) })
    })
  }

  const campo = (nombre) => ({
    id: nombre,
    value: campos[nombre],
    onChange: (e) => setCampos((c) => ({ ...c, [nombre]: e.target.value })),
    autoComplete: 'off',
    required: true,
  })

  return (
    <>
      <EstadoConsulta consulta={consulta} />
      {menu?.length === 0 && (
        <Vacio icono="menu">No tienes productos activos. <a href="#/restaurante/menu">Ir a tu menú</a></Vacio>
      )}
      {menu?.length > 0 && (
        <form className="formulario formulario-pantalla" onSubmit={revisar} noValidate>
          <div className="rejilla">
            <section className="tarjeta" aria-labelledby="titulo-menu">
              <h2 id="titulo-menu">Productos</h2>
              <ul className="lista">
                {menu.map((p) => (
                  <Producto
                    key={p.id}
                    producto={p}
                    cantidad={cantidades[p.id] ?? 0}
                    alCambiar={(n) => setCantidades((c) => ({ ...c, [p.id]: n }))}
                  />
                ))}
              </ul>
            </section>
            <section className="tarjeta" aria-labelledby="titulo-entrega">
              <h2 id="titulo-entrega">Entrega</h2>
              <label htmlFor="clienteNombre">Nombre del cliente</label>
              <input {...campo('clienteNombre')} maxLength={100} />
              <label htmlFor="clienteTelefono">Teléfono del cliente, con WhatsApp</label>
              <input {...campo('clienteTelefono')} type="tel" maxLength={30} />
              <label htmlFor="clienteDireccion">Dirección del cliente</label>
              <textarea {...campo('clienteDireccion')} rows={2} maxLength={300} />
              <label htmlFor="distanciaKm">Distancia en km</label>
              <input {...campo('distanciaKm')} inputMode="decimal" />
              <label htmlFor="dia">Día</label>
              <input {...campo('dia')} type="date" />
            </section>
          </div>
          <BarraAccion>
            {error && <Aviso tipo="error" role="alert">{error}</Aviso>}
            <button type="submit" className="boton" disabled={ocupado}>Ver total</button>
          </BarraAccion>
        </form>
      )}
    </>
  )
}
