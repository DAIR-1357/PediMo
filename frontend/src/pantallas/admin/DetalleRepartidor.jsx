import { useCallback } from 'react'
import { camposRepartidor, prepararRepartidor } from '../../admin/datos.js'
import Aviso from '../../componentes/Aviso.jsx'
import Icono from '../../componentes/Icono.jsx'
import Vacio from '../../componentes/Vacio.jsx'
import { formatoPesos } from '../../formato.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import Calificaciones from './Calificaciones.jsx'
import ConConsulta from './ConConsulta.jsx'
import CuentaRepartidor from './CuentaRepartidor.jsx'
import DatosAlta from './DatosAlta.jsx'
import DatosVehiculo from './DatosVehiculo.jsx'
import EnviarAcceso from './EnviarAcceso.jsx'
import EstadoAlta from './EstadoAlta.jsx'
import Fotos from './Fotos.jsx'

export default function DetalleRepartidor({ api, id }) {
  // La API no tiene consulta de un solo repartidor: se toma de la lista.
  const consulta = useConsulta(useCallback(async () => (await api.obtenerRepartidores()).find((r) => r.id === id) ?? null, [api, id]))
  const { recargar } = consulta

  return (
    <>
      <a className="volver" href="#/admin/repartidores"><Icono nombre="volver" />Volver a repartidores</a>
      <ConConsulta consulta={consulta}>
        {(r) => r === null ? <Vacio icono="repartidores">Repartidor no encontrado.</Vacio> : (
          <>
            <DatosAlta
              titulo={r.nombre}
              actual={r}
              campos={camposRepartidor(r)}
              preparar={prepararRepartidor}
              guardar={async (cambios) => {
                await api.editarRepartidor(id, cambios)
                recargar()
              }}
            >
              <p>Teléfono: {r.telefono}</p>
              {r.estado === 'ACTIVO' && <p>Pedidos nuevos: {r.disponible ? 'disponible' : 'no disponible'}</p>}
              <p>INE: termina en {r.ineTerminacion}</p>
              <p>Capital máximo: {formatoPesos(r.capitalMaximoCentavos)}</p>
              <p>Límite de deuda: {r.topeDeudaCentavos === null ? 'el general, de Reglas' : r.topeDeudaCentavos === 0 ? 'sin límite' : formatoPesos(r.topeDeudaCentavos)}</p>
              <DatosVehiculo datos={r} />
              {r.perfilPendiente && <Aviso>Todavía no completa su perfil: no puede ver ni tomar pedidos.</Aviso>}
              <Fotos fotos={r.fotos} api={api} />
              <p className="nota">Número de repartidor: {r.id}</p>
            </DatosAlta>
            <CuentaRepartidor api={api} id={id} />
            <Calificaciones api={api} tipo="repartidores" id={id} />
            <EnviarAcceso cuenta={r} generar={(telefono) => api.generarEnlaceRepartidor(id, telefono)} alTerminar={recargar} />
            <EstadoAlta
              estado={r.estado}
              efecto="Suspendido o de baja no puede entrar ni tomar pedidos. Antes debe terminar los que tenga activos. La baja borra para siempre sus fotos de INE, licencia y póliza."
              cambiar={async (cambio) => {
                await api.cambiarEstadoRepartidor(id, cambio)
                recargar()
              }}
            />
          </>
        )}
      </ConConsulta>
    </>
  )
}
