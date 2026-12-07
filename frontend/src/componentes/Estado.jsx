// Estados de pedidos, reclamos, cortes y cuentas. El texto siempre dice el estado: el color solo ayuda a ubicarlo.
const TONOS = {
  PENDIENTE: 'alerta',
  ABIERTO: 'alerta',
  SUSPENDIDO: 'alerta',
  ENTREGADO: 'exito',
  APROBADO: 'exito',
  PAGADO: 'exito',
  ACTIVO: 'exito',
  CANCELADO: 'error',
  DEVUELTO: 'error',
  RECHAZADO: 'error',
  BAJA: 'error',
}

/** @param valor estado del servidor. Los demás, como ASIGNADO o RECOGIDO, van en azul. */
export default function Estado({ valor, children }) {
  return <span className={`estado estado-${TONOS[valor] ?? 'curso'}`}>{children}</span>
}
