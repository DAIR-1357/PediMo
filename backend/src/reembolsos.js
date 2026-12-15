// Dinero que se le devuelve a un cliente al resolver su reporte. Lo crea rutas/admin/soporte.js.
//   A dónde: a su tarjeta, hasta lo que se cobró en ella; lo demás, a su saldo (saldoCliente.js). Lo pagado en efectivo, todo a saldo.
//   Quién lo paga: el negocio en su corte (cortes.js), el repartidor en su cuenta (cuentaRepartidor.js) o Pedimo.
// La parte a tarjeta la devuelve pagos/reembolsos.js después de guardar; si falla, se reintenta.

const { aCentavos, aPesos } = require("./calculos/dinero");
const { montosPedido } = require("./calculos/montosPedido");
const { repartirDevolucion } = require("./calculos/saldo");
const { ErrorEntrada } = require("./entrada");
const { diaMexico } = require("./semana");

const RESPONSABLES = Object.freeze(["NEGOCIO", "REPARTIDOR", "PEDIMO"]);

const sumar = (reembolsos, campo) => reembolsos.reduce((total, r) => total + aCentavos(r[campo]), 0);

/** Solo lo que el cliente pagó y no se le ha devuelto por otro lado. */
const fueCobrado = (p) => p.estado === "ENTREGADO" || p.causaCancelacion === "CLIENTE";

/**
 * Lo más que se puede devolver, en centavos, según quién lo paga. La cuota, la propina y la prioridad no fueron del negocio:
 * de ellas solo responde Pedimo.
 * @param p con `reembolsos`
 * @returns {{ NEGOCIO:number, REPARTIDOR:number, PEDIMO:number }}
 */
function maximosReembolso(p) {
  if (!fueCobrado(p)) return { NEGOCIO: 0, REPARTIDOR: 0, PEDIMO: 0 };
  const m = montosPedido(p);
  const porDevolver = Math.max(0, m.totalClienteCentavos - sumar(p.reembolsos, "monto"));
  const ajeno = sumar(p.reembolsos.filter((r) => r.responsable !== "PEDIMO"), "monto");
  const deOtro = Math.min(porDevolver, Math.max(0, m.montoComidaCentavos + m.tarifaClienteCentavos - ajeno));
  return { NEGOCIO: deOtro, REPARTIDOR: p.repartidorId === null ? 0 : deOtro, PEDIMO: porDevolver };
}

/** @returns { montoCentavos, responsable }, o null si no se devuelve nada */
function leerReembolso(valor) {
  if (valor === undefined || valor === null) return null;
  const { montoCentavos, responsable } = valor;
  if (!Number.isSafeInteger(montoCentavos) || montoCentavos <= 0) throw new ErrorEntrada("Escribe cuánto se le devuelve al cliente");
  if (!RESPONSABLES.includes(responsable)) throw new ErrorEntrada("Elige quién paga el reembolso");
  return { montoCentavos, responsable };
}

/** Columnas del pedido y de sus reembolsos que usa maximosReembolso(). */
const INCLUIR_REEMBOLSABLE = { reembolsos: true, pago: { select: { estado: true, idPago: true, monto: true, quitado: true } } };

/**
 * Dentro de la transacción que resuelve el reporte. Con el cliente bloqueado: dos reembolsos del mismo pedido van uno por uno.
 * @param reporte con clienteId y pedidoId
 */
async function crearReembolso(tx, { reporte, montoCentavos, responsable, ahora }) {
  if (reporte.clienteId === null || reporte.pedidoId === null) throw new ErrorEntrada("Solo se devuelve dinero en el reporte de un cliente");
  const { restauranteId, repartidorId } = await tx.pedido.findUnique({ where: { id: reporte.pedidoId }, select: { restauranteId: true, repartidorId: true } });
  // La misma fila que bloquean el corte, y los pagos al repartidor: ninguno se calcula a la mitad.
  if (responsable === "NEGOCIO") await tx.$queryRaw`SELECT id FROM restaurantes WHERE id = ${restauranteId} FOR UPDATE`;
  if (responsable === "REPARTIDOR" && repartidorId !== null) await tx.$queryRaw`SELECT id FROM repartidores WHERE id = ${repartidorId} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM clientes WHERE id = ${reporte.clienteId} FOR UPDATE`;

  const pedido = await tx.pedido.findUnique({ where: { id: reporte.pedidoId }, include: INCLUIR_REEMBOLSABLE });
  if (!fueCobrado(pedido)) throw new ErrorEntrada("El cliente no pagó ese pedido, o ya se le devolvió: no hay nada que reembolsar", 409);
  if (responsable === "REPARTIDOR" && repartidorId === null) throw new ErrorEntrada("Ese pedido no tuvo repartidor");
  const maximo = maximosReembolso(pedido)[responsable];
  if (montoCentavos > maximo) throw new ErrorEntrada(`Lo más que se puede devolver es $${aPesos(maximo)}`);

  const enTarjeta = pedido.pago?.estado === "APROBADO" && pedido.pago.idPago !== null ? aCentavos(pedido.pago.monto) - aCentavos(pedido.pago.quitado) - sumar(pedido.reembolsos, "montoTarjeta") : 0;
  const { aTarjetaCentavos, aSaldoCentavos } = repartirDevolucion({ devolucionCentavos: montoCentavos, tarjetaCentavos: enTarjeta });
  return tx.reembolso.create({
    data: {
      reporteId: reporte.id, pedidoId: pedido.id, clienteId: reporte.clienteId, responsable,
      monto: aPesos(montoCentavos), montoTarjeta: aPesos(aTarjetaCentavos), montoSaldo: aPesos(aSaldoCentavos),
      dia: diaMexico(ahora), creadoEn: ahora, hechoEn: aTarjetaCentavos === 0 ? ahora : null,
    },
  });
}

/** Como lo ve el cliente en su reporte. */
const presentarReembolso = (r) => ({
  montoCentavos: aCentavos(r.monto),
  aTarjetaCentavos: aCentavos(r.montoTarjeta),
  aSaldoCentavos: aCentavos(r.montoSaldo),
  hecho: r.hechoEn !== null, // false: la devolución a la tarjeta está en proceso
});

module.exports = { crearReembolso, INCLUIR_REEMBOLSABLE, leerReembolso, maximosReembolso, presentarReembolso };
