// Cierre del día del repartidor. Función pura: sin base de datos, red ni fecha actual.
// Todos los montos en centavos enteros.

// comisionEnvio puede ser negativa: si la tarifa es menor que el pago mínimo,
// la plataforma pone la diferencia (decisión de E1).
const CAMPOS_NO_NEGATIVOS = ["tarifaClienteCentavos", "pagoRepartidorCentavos", "totalCobradoCentavos"];

function validarMonto(valor, nombre, idPedido, permitirNegativo = false) {
  if (!Number.isSafeInteger(valor) || (!permitirNegativo && valor < 0)) {
    const tipo = permitirNegativo ? "un entero de centavos" : "un entero de centavos no negativo";
    throw new TypeError(`Pedido ${idPedido}: ${nombre} debe ser ${tipo} (recibido: ${valor})`);
  }
}

/**
 * Suma por separado los montos de los pedidos entregados del día.
 * - efectivoAEntregarCentavos: suma de comisionEnvio (lo que el repartidor entrega a la plataforma).
 *   En los pagados con tarjeta (pagadoConTarjeta) no cobró nada: Pedimo le debe su pago, que se resta.
 *   Por eso puede quedar negativo: Pedimo le debe.
 * - gananciasCentavos: suma de pagoRepartidor.
 * - totalCobradoCentavos: suma de lo cobrado a los clientes.
 * Los tres totales nunca se suman entre sí.
 *
 * Cada pedido debe cumplir pagoRepartidor + comisionEnvio = tarifaCliente.
 *
 * @param {Array<{id?:number, tarifaClienteCentavos:number, comisionEnvioCentavos:number,
 *   pagoRepartidorCentavos:number, totalCobradoCentavos:number}>} pedidos
 */
function calcularCierreDia(pedidos) {
  if (!Array.isArray(pedidos)) throw new TypeError("pedidos debe ser una lista");

  const cierre = { efectivoAEntregarCentavos: 0, gananciasCentavos: 0, totalCobradoCentavos: 0 };

  pedidos.forEach((p, i) => {
    if (p === null || typeof p !== "object") throw new TypeError(`Pedido en posición ${i}: inválido`);
    const idPedido = p.id ?? `en posición ${i} (sin id)`;
    for (const campo of CAMPOS_NO_NEGATIVOS) validarMonto(p[campo], campo, idPedido);
    validarMonto(p.comisionEnvioCentavos, "comisionEnvioCentavos", idPedido, true);

    if (p.pagoRepartidorCentavos + p.comisionEnvioCentavos !== p.tarifaClienteCentavos) {
      throw new RangeError(
        `Pedido ${idPedido}: pagoRepartidor (${p.pagoRepartidorCentavos}) + comisionEnvio (${p.comisionEnvioCentavos}) ` +
          `no es igual a la tarifa del envío (${p.tarifaClienteCentavos})`
      );
    }

    if (p.pagadoConTarjeta === true) {
      if (p.totalCobradoCentavos !== 0) throw new RangeError(`Pedido ${idPedido}: con tarjeta el repartidor no cobra nada`);
      cierre.efectivoAEntregarCentavos -= p.pagoRepartidorCentavos;
    } else {
      cierre.efectivoAEntregarCentavos += p.comisionEnvioCentavos;
    }
    cierre.gananciasCentavos += p.pagoRepartidorCentavos;
    cierre.totalCobradoCentavos += p.totalCobradoCentavos;
  });

  for (const [campo, valor] of Object.entries(cierre)) {
    if (!Number.isSafeInteger(valor)) throw new RangeError(`${campo} fuera de rango`);
  }
  return cierre;
}

module.exports = { calcularCierreDia };
