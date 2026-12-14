// Saldo a favor del cliente. La misma cuenta que hace el servidor al pedir (backend/src/calculos/saldo.js).

/** Cuánto se usa en un pedido, en centavos. Con tarjeta siempre queda un mínimo por cobrar. @param cotizacion la del servidor */
export function saldoAplicable({ saldoCentavos = 0, minimoTarjetaCentavos = 0 }, { totalCentavos, metodoPago }) {
  const maximo = metodoPago === 'TARJETA' ? Math.max(0, totalCentavos - minimoTarjetaCentavos) : totalCentavos
  return Math.min(saldoCentavos, maximo)
}
