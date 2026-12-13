// Montos guardados de un pedido, en centavos. No recalcula: usa la foto del momento en que se registró.
// Única definición de lo que paga el cliente: productos + envío + cuota de servicio + propina + prioridad - cupón.

const { aCentavos } = require("./dinero");

/** Función pura. Todos los montos en centavos enteros. */
function totalCliente({ montoComidaCentavos, tarifaClienteCentavos, cuotaServicioCentavos, propinaCentavos, cargoPrioridadCentavos, descuentoCuponCentavos }) {
  const total = montoComidaCentavos + tarifaClienteCentavos + cuotaServicioCentavos + propinaCentavos + cargoPrioridadCentavos - descuentoCuponCentavos;
  if (!Number.isSafeInteger(total) || total < 0) throw new TypeError(`Total del cliente inválido: ${total}`);
  return total;
}

/** Función pura. */
function montosPedido(p) {
  const montoComidaCentavos = aCentavos(p.montoComida);
  const tarifaClienteCentavos = aCentavos(p.tarifaCliente);
  const cuotaServicioCentavos = aCentavos(p.cuotaServicio);
  const propinaCentavos = aCentavos(p.propina);
  const cargoPrioridadCentavos = aCentavos(p.cargoPrioridad);
  const descuentoCuponCentavos = aCentavos(p.descuentoCupon);
  const pagoRepartidorCentavos = aCentavos(p.pagoRepartidor);
  const totalClienteCentavos = totalCliente({
    montoComidaCentavos, tarifaClienteCentavos, cuotaServicioCentavos, propinaCentavos, cargoPrioridadCentavos, descuentoCuponCentavos,
  });
  return {
    montoComidaCentavos,
    tarifaClienteCentavos,
    cuotaServicioCentavos,
    propinaCentavos,
    cargoPrioridadCentavos,
    descuentoCuponCentavos, // lo paga Pedimo
    totalClienteCentavos,
    pagoRepartidorCentavos,
    // Su parte del envío, más la propina y la prioridad completas.
    gananciaRepartidorCentavos: pagoRepartidorCentavos + propinaCentavos + cargoPrioridadCentavos,
    comisionEnvioCentavos: aCentavos(p.comisionEnvio),
    // Lo que el repartidor cobra al cliente: el total.
    // Con pago anticipado el restaurante ya cobró la comida: se cobra lo demás.
    // Con tarjeta el cliente ya pagó todo a Pedimo: no se cobra nada.
    totalCobrarCentavos:
      p.metodoPago === "TARJETA" ? 0 : totalClienteCentavos - (p.pagadoAnticipado ? montoComidaCentavos : 0),
  };
}

module.exports = { montosPedido, totalCliente };
