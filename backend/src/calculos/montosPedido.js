// Montos guardados de un pedido, en centavos. No recalcula: usa la foto del momento en que se registró.

const { aCentavos } = require("./dinero");

/** Función pura. */
function montosPedido(p) {
  const montoComidaCentavos = aCentavos(p.montoComida);
  const tarifaClienteCentavos = aCentavos(p.tarifaCliente);
  return {
    montoComidaCentavos,
    tarifaClienteCentavos,
    pagoRepartidorCentavos: aCentavos(p.pagoRepartidor),
    comisionEnvioCentavos: aCentavos(p.comisionEnvio),
    // Lo que el repartidor cobra al cliente: comida + tarifa del envío.
    // Con pago anticipado el restaurante ya cobró la comida: solo se cobra la tarifa.
    // Con tarjeta el cliente ya pagó todo a Pedimo: no se cobra nada.
    totalCobrarCentavos:
      p.metodoPago === "TARJETA" ? 0 : (p.pagadoAnticipado ? 0 : montoComidaCentavos) + tarifaClienteCentavos,
  };
}

module.exports = { montosPedido };
