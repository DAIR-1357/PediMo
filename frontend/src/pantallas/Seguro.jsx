import Datos from '../componentes/Datos.jsx'
import { formatoFecha } from '../formato.js'
import { useConsulta } from '../restaurante/useConsulta.js'

/** Seguro de accidentes que contrata Pedimo. Sin uno vigente, la sección no aparece. */
export default function Seguro({ obtener }) {
  const seguro = useConsulta(obtener).datos?.seguro
  if (!seguro) return null
  return (
    <section className="tarjeta" aria-label="Seguro de accidentes">
      <h2>Seguro de accidentes</h2>
      <Datos filas={[['Aseguradora', seguro.aseguradora], ['Póliza', seguro.poliza], ['Vigente hasta', formatoFecha(seguro.venceEn)]]} />
      <h3>Si tienes un accidente</h3>
      <p className="texto-libre">{seguro.pasos}</p>
      <a className="boton" href={`tel:${seguro.telefono}`}>Llamar a la aseguradora: {seguro.telefono}</a>
    </section>
  )
}
