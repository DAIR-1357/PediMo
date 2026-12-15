// Montos de un pedido cuando el negocio quita lo que se le agotó, al aceptarlo. Función pura, en centavos enteros.
// Se usan los precios guardados en el pedido. El envío, la cuota de servicio, la propina y la prioridad no cambian,
// y no se vuelve a exigir el pedido mínimo.

const { comisionRestaurante } = require("./comisiones");
const { calcularMontoComida } = require("./montoComida");
const { totalCliente } = require("./montosPedido");
const { repartirDevolucion } = require("./saldo");

/**
 * @param montos los guardados: { montoComidaCentavos, tarifaClienteCentavos, cuotaServicioCentavos, propinaCentavos,
 *   cargoPrioridadCentavos, descuentoCuponCentavos, saldoUsadoCentavos }
 * @param quedan [{ precioCentavos, cantidad }] los productos que sí se mandan
 * @param comisionPb comisión del negocio, en puntos base
 * @returns montoComida, comision, descuentoCupon y saldoUsado nuevos, y la diferencia: cuánto baja lo que paga con tarjeta o en
 *   efectivo (aPago) y cuánto regresa a su saldo (aSaldo)
 */
function quitarProductos({ montos, quedan, comisionPb }) {
  const montoComidaCentavos = calcularMontoComida(quedan);
  if (montoComidaCentavos > montos.montoComidaCentavos) throw new TypeError("Al quitar productos el pedido no puede costar más");
  // El cupón se conserva, sin pasar de los productos y el envío que quedan.
  const descuentoCuponCentavos = Math.min(montos.descuentoCuponCentavos, montoComidaCentavos + montos.tarifaClienteCentavos);
  const antes = totalCliente(montos);
  const diferenciaCentavos = antes - totalCliente({ ...montos, montoComidaCentavos, descuentoCuponCentavos });
  // Primero baja lo que paga con tarjeta o en efectivo; lo demás regresa a su saldo.
  const { aTarjetaCentavos: aPagoCentavos, aSaldoCentavos } = repartirDevolucion({
    devolucionCentavos: diferenciaCentavos,
    tarjetaCentavos: antes - montos.saldoUsadoCentavos,
  });
  return {
    montoComidaCentavos,
    comisionCentavos: comisionRestaurante(montoComidaCentavos, comisionPb),
    descuentoCuponCentavos,
    saldoUsadoCentavos: montos.saldoUsadoCentavos - aSaldoCentavos,
    diferenciaCentavos,
    aPagoCentavos,
    aSaldoCentavos,
  };
}

module.exports = { quitarProductos };
