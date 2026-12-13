import Aviso from '../../componentes/Aviso.jsx'

/** A dónde transferirle. @param cuenta { clabe, banco, titular, reciente } o null */
export default function CuentaBancariaRepartidor({ cuenta }) {
  if (cuenta === null) return <p className="nota">No ha guardado su CLABE. Pídele que la agregue en su cuenta.</p>
  return (
    <>
      <p>CLABE <strong>{cuenta.clabe}</strong><br />{cuenta.banco}, a nombre de {cuenta.titular}</p>
      {cuenta.reciente && <Aviso>Cambió esta cuenta hace menos de 7 días. Llámale para confirmarla antes de pagar.</Aviso>}
    </>
  )
}
