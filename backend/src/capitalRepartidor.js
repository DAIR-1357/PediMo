// Capital de un repartidor con los pedidos que lleva ahora. Las reglas están en calculos/capital.js.

const { capitalDelPedido, capitalDisponible } = require("./calculos/capital");
const { aCentavos } = require("./calculos/dinero");
const { ESTADOS_ACTIVOS } = require("./limites");

/** Lo que hay que leer de un pedido para saber cuánto capital usa. */
const CAMPOS_CAPITAL = { montoComida: true, metodoPago: true, pagadoAnticipado: true };

const paraCapital = (p) => ({ montoComidaCentavos: aCentavos(p.montoComida), metodoPago: p.metodoPago, pagadoAnticipado: p.pagadoAnticipado });

const capitalRequerido = (pedido) => capitalDelPedido(paraCapital(pedido));
const calcularDisponible = (capitalMaximo, activos) => capitalDisponible(aCentavos(capitalMaximo), activos.map(paraCapital));

/** @param cliente prisma o una transacción. @returns { capitalCentavos, activos: cuántos pedidos lleva } */
async function leerCapital(cliente, repartidorId) {
  const { capitalMaximo, pedidos } = await cliente.repartidor.findUnique({
    where: { id: repartidorId },
    select: { capitalMaximo: true, pedidos: { where: { estado: { in: ESTADOS_ACTIVOS } }, select: CAMPOS_CAPITAL } },
  });
  return { capitalCentavos: calcularDisponible(capitalMaximo, pedidos), activos: pedidos.length };
}

module.exports = { CAMPOS_CAPITAL, capitalRequerido, calcularDisponible, leerCapital };
