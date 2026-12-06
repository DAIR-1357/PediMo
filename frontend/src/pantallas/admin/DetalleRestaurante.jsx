import { useCallback, useState } from 'react'
import { camposRestaurante, prepararRestaurante } from '../../admin/datos.js'
import { contarPedidos } from '../../restaurante/textos.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import ConConsulta from './ConConsulta.jsx'
import DatosAlta from './DatosAlta.jsx'
import EstadoAlta from './EstadoAlta.jsx'
import GenerarPin from './GenerarPin.jsx'
import Menu from './Menu.jsx'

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
      <a className="volver" href="#/admin/restaurantes">Volver a restaurantes</a>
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
              <p>{r.direccion}</p>
              <p>Contacto: {r.contacto}</p>
              <p>Comisión: {r.comisionPorcentaje}%</p>
              <p className="nota">Número de restaurante: {r.id}</p>
            </DatosAlta>
            {enCurso > 0 && (
              <p className="aviso aviso-alerta" role="status">Tiene {contarPedidos(enCurso)} en curso, que continúan hasta terminar.</p>
            )}
            <GenerarPin numero={id} generar={() => api.generarPinRestaurante(id)} />
            <EstadoAlta
              estado={r.estado}
              efecto="Suspendido o de baja no puede entrar ni registrar pedidos. Lo que debe se sigue cobrando en su corte."
              cambiar={cambiarEstado}
            />
            <Menu api={api} restauranteId={id} productos={productos} recargar={recargar} />
          </>
        )}
      </ConConsulta>
    </>
  )
}
