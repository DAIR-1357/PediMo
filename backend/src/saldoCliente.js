// Saldo de un cliente de la app. No se guarda: son sus reembolsos a saldo menos lo que ya usó en pedidos.

const { aCentavos } = require("./calculos/dinero");
const { cargoDe, CAMPOS_COBRO, desistio } = require("./desistir");
const { ESTADOS_SIN_COBRO, pagoRetenido } = require("./pagos/estados");

/** Lo que gastó de verdad en un pedido. Cancelado o rechazado se le regresa, salvo lo que no se le devuelve por su causa. */
function saldoGastado(p) {
  const usado = aCentavos(p.saldoUsado);
  if (desistio(p)) return usado - cargoDe(p).aSaldoCentavos;
  return ESTADOS_SIN_COBRO.includes(p.estado) && !pagoRetenido(p) ? 0 : usado;
}

/** @param cliente prisma o una transacción. Para gastarlo, con la fila del cliente bloqueada. @returns centavos */
async function leerSaldo(cliente, clienteId) {
  const { _sum } = await cliente.reembolso.aggregate({ where: { clienteId }, _sum: { montoSaldo: true } });
  const pedidos = await cliente.pedido.findMany({
    where: { clienteId, saldoUsado: { gt: 0 } },
    select: { ...CAMPOS_COBRO, estado: true, porResolver: true, confirmarAntesDe: true },
  });
  return pedidos.reduce((saldo, p) => saldo - saldoGastado(p), aCentavos(_sum.montoSaldo ?? "0"));
}

module.exports = { leerSaldo, saldoGastado };
