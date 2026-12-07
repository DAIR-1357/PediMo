import Icono from './Icono.jsx'

/** @param tipo 'alerta', 'error' o 'exito'. El role lo pone quien lo usa. */
export default function Aviso({ tipo = 'alerta', children, ...resto }) {
  return (
    <p className={`aviso aviso-${tipo}`} {...resto}>
      <Icono nombre={tipo} />
      <span>{children}</span>
    </p>
  )
}
