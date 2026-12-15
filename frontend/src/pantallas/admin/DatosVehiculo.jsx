import { formatoFecha } from '../../formato.js'
import { textoVehiculo } from '../../solicitud.js'

function Vigencia({ nombre, dia, vencida }) {
  if (!dia) return <p className="texto-error">{nombre}: sin documento. Pídele que lo mande desde su perfil</p>
  return <p className={vencida ? 'texto-error' : undefined}>{nombre}: {vencida ? 'venció' : 'vence'} el {formatoFecha(dia)}</p>
}

/** Edad, vehículo y vigencias de una solicitud o un repartidor. Las altas manuales no los tienen. */
export default function DatosVehiculo({ datos: r }) {
  const detalle = [r.vehiculoMarca, r.vehiculoModelo, r.vehiculoColor].filter(Boolean).join(', ')
  return (
    <>
      {!r.tipoVehiculo && <p className="nota">Sin documentos: es un alta manual. No se puede saber si reparte en motocicleta ni si su licencia y seguro están vigentes.</p>}
      {r.edad !== null && <p>Edad: {r.edad} años (nació el {formatoFecha(r.fechaNacimiento)})</p>}
      {r.tipoVehiculo && <p>Reparte en {textoVehiculo(r.tipoVehiculo).toLowerCase()}{detalle && `: ${detalle}`}</p>}
      {r.tipoVehiculo === 'MOTOCICLETA' && (
        <>
          <p>Placas: {r.placas}. La moto {r.vehiculoPropio ? 'es suya' : 'no es suya'}</p>
          <Vigencia nombre="Licencia" dia={r.licenciaVence} vencida={r.licenciaVencida} />
          <Vigencia nombre="Seguro" dia={r.seguroVence} vencida={r.seguroVencido} />
        </>
      )}
    </>
  )
}
