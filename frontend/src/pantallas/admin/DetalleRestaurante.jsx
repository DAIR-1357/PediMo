import { useCallback, useState } from 'react'
import { camposRestaurante, prepararRestaurante } from '../../admin/datos.js'
import Aviso from '../../componentes/Aviso.jsx'
import Icono from '../../componentes/Icono.jsx'
import { contarPedidos } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Calificaciones from './Calificaciones.jsx'
import ConConsulta from './ConConsulta.jsx'
import DatosAlta from './DatosAlta.jsx'
import EnviarAcceso from './EnviarAcceso.jsx'
import EstadoAlta from './EstadoAlta.jsx'
import Fotos from './Fotos.jsx'
import Menu from './Menu.jsx'
import UbicacionNegocio from './UbicacionNegocio.jsx'

export default function DetalleRestaurante({ api, id }) {
  const consulta = useConsulta(useCallback(() => api.obtenerMenu(id), [api, id]))
  const [enCurso, setEnCurso] = useState(0)
  const { recargar } = consulta

  async function cambiarEstado(cambio) {
    const { pedidosEnCurso } = await api.cambiarEstadoRestaurante(id, cambio)
    setEnCurso(cambio.estado === 'ACTIVO' ? 0 : pedidosEnCurso)
    recargar()
  }

  return (
    <>
      <a className="volver" href="#/admin/restaurantes"><Icono nombre="volver" />Volver a negocios</a>
      <ConConsulta consulta={consulta}>
        {({ restaurante: r, productos }) => (
          <>
            <DatosAlta
              titulo={r.nombre}
              actual={r}
              campos={camposRestaurante(r)}
              preparar={prepararRestaurante}
              guardar={async (cambios) => {
                await api.editarRestaurante(id, cambios)
                recargar()
              }}
            >
              {r.giro && <p>Giro: {r.giro}</p>}
              <p>{r.direccion}</p>
              <p>Contacto: {r.contacto}</p>
              <p>Comisión: {r.comisionPorcentaje}%</p>
              <p>{r.preciosConIva ? 'Sus precios incluyen IVA' : 'Sus precios no llevan IVA'}</p>
              <p>{r.alcoholAutorizado ? 'Autorizado para vender alcohol' : 'Sin autorización para vender alcohol'}</p>
              <p className="nota">Número de negocio: {r.id}</p>
              <Fotos fotos={r.fotos} api={api} />
            </DatosAlta>
            <UbicacionNegocio
              ubicacion={r.ubicacion}
              guardar={async (ubicacion) => {
                await api.editarRestaurante(id, { ubicacion })
                recargar()
              }}
            />
            {enCurso > 0 && (
              <Aviso role="status">Tiene {contarPedidos(enCurso)} en curso, que continúan hasta terminar.</Aviso>
            )}
            <EnviarAcceso cuenta={r} generar={(telefono) => api.generarEnlaceRestaurante(id, telefono)} alTerminar={recargar} />
            <EstadoAlta
              estado={r.estado}
              efecto="Suspendido o de baja no puede entrar ni registrar pedidos. Lo que debe se sigue cobrando en su corte. La baja borra para siempre las fotos de la INE."
              cambiar={cambiarEstado}
            />
            <Calificaciones api={api} tipo="restaurantes" id={id} />
            <Menu
              productos={productos}
              ocultar={async (productoId, motivo) => {
                await api.ocultarProducto(id, productoId, motivo)
                recargar()
              }}
            />
          </>
        )}
      </ConConsulta>
    </>
  )
}
