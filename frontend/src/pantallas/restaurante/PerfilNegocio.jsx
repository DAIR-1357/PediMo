import { useCallback, useState } from 'react'
import { crearApiRestaurante } from '../../restaurante/api.js'
import { useConsulta } from '../../restaurante/useConsulta.js'
import FotoRemota from '../FotoRemota.jsx'
import Mapa from '../Mapa.jsx'
import EstadoConsulta from './EstadoConsulta.jsx'

/** Datos del negocio, de solo lectura. Usar con key={restauranteId}. */
export default function PerfilNegocio({ restauranteId, alPerderAcceso }) {
  const [api] = useState(() => crearApiRestaurante(restauranteId, { alPerderAcceso }))
  const consulta = useConsulta(useCallback(() => api.obtenerPerfil(), [api]))
  const p = consulta.datos
  return (
    <>
      <EstadoConsulta consulta={consulta} />
      {p && (
        <>
          <p><strong>{p.nombre}</strong></p>
          {p.giro && <p>Giro: {p.giro}</p>}
          <p>{p.direccion}</p>
          <p>Contacto: {p.contacto}</p>
          {p.ubicacion && <Mapa key={`${p.ubicacion.latitud},${p.ubicacion.longitud}`} inicial={p.ubicacion} />}
          <div className="fotos">
            {p.fotos.map((f) => <FotoRemota key={f.id} foto={f} etiqueta="Foto del negocio" obtener={api.obtenerFoto} />)}
          </div>
          <p className="nota">Para cambiar estos datos, habla con el administrador.</p>
        </>
      )}
    </>
  )
}
