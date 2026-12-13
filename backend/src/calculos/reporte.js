// Cuenta del repartidor y reporte de la plataforma. Funciones puras, en centavos enteros.

const { calcularCierreDia } = require("./cierre");
const { resumirPedidos } = require("./corte");
const { repartidorCobra, repartirCancelacion } = require("./cancelacion");

function sumarMontos(montos, nombre) {
  return montos.reduce((total, monto) => {
    if (!Number.isSafeInteger(monto) || monto < 0) {
      throw new TypeError(`${nombre} debe ser un entero de centavos no negativo (recibido: ${monto})`);
    }
    const suma = total + monto;
    if (!Number.isSafeInteger(suma)) throw new RangeError(`${nombre}: total fuera de rango`);
    return suma;
  }, 0);
}

/** Totales de envío de los pedidos ENTREGADO, con la misma suma que el cierre del repartidor. */
function sumarEnvios(entregados) {
  return calcularCierreDia(
    entregados.map((p) => ({
      ...p,
      totalCobradoCentavos: p.pagadoConTarjeta === true ? 0 : p.montoComidaCentavos + p.tarifaClienteCentavos,
    }))
  );
}

/**
 * Cuenta acumulada de un repartidor. Dan ganancia y comisión los pedidos ENTREGADO, y los pagados con tarjeta que
 * no se entregaron por causa del cliente (calculos/cancelacion.js).
 * - descuentosCentavos: productos de pedidos con tarjeta que no se entregaron por causa del repartidor.
 * - pagosRecibidosCentavos: lo que Pedimo ya le pagó.
 * - capitalUsadoCentavos: comida de los pedidos RECOGIDO, que ya pagó y todavía no cobra.
 * - pendienteCentavos: comisión de envío generada, más descuentos y pagos recibidos, menos la entregada. Negativo si la plataforma le debe
 *   (comisiones de envío negativas, decisión de E1, o pedidos con tarjeta: ahí no cobró y Pedimo le debe su pago).
 * Los pedidos con pagadoConTarjeta deben venir con montoComidaCentavos 0: no usan su capital.
 * @param {{pedidos: Array<{id?:number, estado:string, montoComidaCentavos:number, tarifaClienteCentavos:number,
 *   pagoRepartidorCentavos:number, comisionEnvioCentavos:number, causaCancelacion?:string|null, descuentoCentavos?:number}>,
 *   entregasCentavos: number[], pagosCentavos?: number[]}} datos
 */
function calcularCuentaRepartidor({ pedidos, entregasCentavos, pagosCentavos = [] }) {
  const entregados = pedidos.filter((p) => p.estado === "ENTREGADO");
  const envios = sumarEnvios(pedidos.filter(repartidorCobra));
  const descuentosCentavos = sumarMontos(pedidos.map((p) => p.descuentoCentavos ?? 0), "Cada descuento");
  const pagosRecibidosCentavos = sumarMontos(pagosCentavos, "Cada pago");
  const comisionEntregadaCentavos = sumarMontos(entregasCentavos, "Cada entrega");
  return {
    pedidosEntregados: entregados.length,
    pedidosActivos: pedidos.filter((p) => p.estado === "ASIGNADO" || p.estado === "RECOGIDO").length,
    gananciaCentavos: envios.gananciasCentavos,
    comisionGeneradaCentavos: envios.efectivoAEntregarCentavos,
    comisionEntregadaCentavos,
    descuentosCentavos,
    pagosRecibidosCentavos,
    pendienteCentavos: envios.efectivoAEntregarCentavos + descuentosCentavos + pagosRecibidosCentavos - comisionEntregadaCentavos,
    capitalUsadoCentavos: sumarMontos(
      pedidos.filter((p) => p.estado === "RECOGIDO").map((p) => p.montoComidaCentavos),
      "El monto de la comida"
    ),
  };
}

/**
 * Lo que Pedimo debe pagarle del último corte: lo que le debía al cerrar, sin pasar de lo que le debe hoy
 * (pudo cobrar efectivo después). Los saldos son pendienteCentavos: negativos si Pedimo le debe.
 */
function porPagarEnCorte(saldoAlCorteCentavos, saldoHoyCentavos) {
  for (const saldo of [saldoAlCorteCentavos, saldoHoyCentavos]) {
    if (!Number.isSafeInteger(saldo)) throw new TypeError(`El saldo debe ser un entero de centavos (recibido: ${saldo})`);
  }
  return Math.max(0, Math.min(-saldoAlCorteCentavos, -saldoHoyCentavos));
}

/**
 * Reporte de un periodo. Cuentan los pedidos ENTREGADO y los que no se entregaron por causa del cliente: se cobraron igual.
 * Los demás con causaCancelacion no son venta: solo cuenta lo que Pedimo perdió al pagarle al negocio.
 * Utilidad = comisiones de restaurante + comisiones de envío - reclamos aprobados - comisiones del procesador de tarjeta
 *   - pérdidas por cancelaciones.
 * No incluye otros gastos.
 * @param {{pedidos: Array<{id?:number, estado:string, montoComidaCentavos:number, comisionCentavos:number,
 *   tarifaClienteCentavos:number, pagoRepartidorCentavos:number, comisionEnvioCentavos:number}>,
 *   reclamosCentavos: number[]}} datos comisionCentavos: la del restaurante. reclamosCentavos: solo aprobados
 */
function calcularReporte({ pedidos, reclamosCentavos, procesadorCentavos = [] }) {
  const cobrados = pedidos.filter(repartidorCobra);
  const { entregados } = resumirPedidos(cobrados);
  const perdidasCancelacionCentavos = sumarMontos(
    pedidos.filter((p) => (p.causaCancelacion ?? null) !== null).map((p) => repartirCancelacion({ ...p, causa: p.causaCancelacion }).perdidaPedimoCentavos),
    "Cada pérdida"
  );
  // La comisión de envío es de la plataforma aunque el cliente pague con tarjeta: aquí no importa quién cobró.
  const comisionesEnvioCentavos = sumarEnvios(
    cobrados.map((p) => ({ ...p, pagadoConTarjeta: false }))
  ).efectivoAEntregarCentavos;
  const reclamosAprobadosCentavos = sumarMontos(reclamosCentavos, "Cada reclamo");
  const comisionesProcesadorCentavos = sumarMontos(procesadorCentavos, "Cada comisión del procesador");
  return {
    pedidosEntregados: cobrados.filter((p) => p.estado === "ENTREGADO").length,
    canceladosCobrados: cobrados.filter((p) => p.estado !== "ENTREGADO").length,
    ventasCentavos: entregados.montoComidaCentavos,
    comisionesRestauranteCentavos: entregados.comisionCentavos,
    comisionesEnvioCentavos,
    reclamosAprobados: reclamosCentavos.length,
    reclamosAprobadosCentavos,
    comisionesProcesadorCentavos,
    perdidasCancelacionCentavos,
    utilidadCentavos:
      entregados.comisionCentavos + comisionesEnvioCentavos - reclamosAprobadosCentavos - comisionesProcesadorCentavos - perdidasCancelacionCentavos,
  };
}

module.exports = { calcularCuentaRepartidor, calcularReporte, porPagarEnCorte };
