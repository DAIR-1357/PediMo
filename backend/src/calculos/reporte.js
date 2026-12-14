// Cuenta del repartidor y reporte de la plataforma. Funciones puras, en centavos enteros.

const { calcularCierreDia } = require("./cierre");
const { resumirPedidos } = require("./corte");
const { totalCliente } = require("./montosPedido");
const { CAUSAS, repartidorCobra, repartirCancelacion } = require("./cancelacion");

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
    entregados.map((p) => {
      const montos = { cuotaServicioCentavos: 0, propinaCentavos: 0, cargoPrioridadCentavos: 0, descuentoCuponCentavos: 0, saldoUsadoCentavos: 0, ...p };
      return { ...montos, totalCobradoCentavos: p.pagadoConTarjeta === true ? 0 : totalCliente(montos) - montos.saldoUsadoCentavos };
    })
  );
}

/**
 * Cuenta acumulada de un repartidor. Dan ganancia y comisión los pedidos ENTREGADO, y los pagados con tarjeta que
 * no se entregaron por causa del cliente o que el cliente canceló con cargo (calculos/cancelacion.js).
 * - descuentosCentavos: productos de pedidos con tarjeta que no se entregaron por causa del repartidor, y reembolsos a clientes
 *   que le tocan (src/reembolsos.js).
 * - pagosRecibidosCentavos: lo que Pedimo ya le pagó.
 * - bonosCentavos: lo que Pedimo le da de más (src/bonos.js). No son parte de gananciaCentavos, que es la de sus pedidos.
 * - capitalUsadoCentavos: comida de los pedidos RECOGIDO, que ya pagó y todavía no cobra.
 * - comisionGeneradaCentavos: lo que sus pedidos le dejan a Pedimo (comisión de envío y cuota de servicio, menos cupones).
 * - pendienteCentavos: comisión generada, más descuentos y pagos recibidos, menos la entregada y los bonos. Negativo si la plataforma le debe
 *   (comisiones de envío negativas, decisión de E1, cupones o saldo del cliente en efectivo, o pedidos con tarjeta: ahí no cobró y Pedimo le debe su pago).
 * Los pedidos con pagadoConTarjeta deben venir con montoComidaCentavos 0: no usan su capital.
 * @param {{pedidos: Array<{id?:number, estado:string, montoComidaCentavos:number, tarifaClienteCentavos:number,
 *   pagoRepartidorCentavos:number, comisionEnvioCentavos:number, causaCancelacion?:string|null, descuentoCentavos?:number}>,
 *   entregasCentavos: number[], pagosCentavos?: number[], bonosCentavos?: number[], reembolsosCentavos?: number[]}} datos
 */
function calcularCuentaRepartidor({ pedidos, entregasCentavos, pagosCentavos = [], bonosCentavos: bonos = [], reembolsosCentavos = [] }) {
  const entregados = pedidos.filter((p) => p.estado === "ENTREGADO");
  const envios = sumarEnvios(pedidos.filter(repartidorCobra));
  const descuentosCentavos = sumarMontos([...pedidos.map((p) => p.descuentoCentavos ?? 0), ...reembolsosCentavos], "Cada descuento");
  const pagosRecibidosCentavos = sumarMontos(pagosCentavos, "Cada pago");
  const bonosCentavos = sumarMontos(bonos, "Cada bono");
  const comisionEntregadaCentavos = sumarMontos(entregasCentavos, "Cada entrega");
  return {
    pedidosEntregados: entregados.length,
    pedidosActivos: pedidos.filter((p) => p.estado === "ASIGNADO" || p.estado === "RECOGIDO").length,
    gananciaCentavos: envios.gananciasCentavos,
    comisionGeneradaCentavos: envios.efectivoAEntregarCentavos,
    comisionEntregadaCentavos,
    descuentosCentavos,
    pagosRecibidosCentavos,
    bonosCentavos,
    pendienteCentavos: envios.efectivoAEntregarCentavos + descuentosCentavos + pagosRecibidosCentavos - comisionEntregadaCentavos - bonosCentavos,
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
 * Reporte de un periodo. Cuentan los pedidos ENTREGADO, los que no se entregaron por causa del cliente y los que canceló con cargo: se cobraron.
 * Los demás con causaCancelacion no son venta: solo cuenta lo que Pedimo perdió al pagarle al negocio.
 * Utilidad = comisiones de restaurante + comisiones de envío + cuotas de servicio - reclamos aprobados - comisiones del procesador de tarjeta
 *   - pérdidas por cancelaciones - cupones - bonos de repartidores - compensaciones a negocios - reembolsos que paga Pedimo.
 * Los reembolsos que pagan el negocio o el repartidor no cuentan: Pedimo los recupera. Tampoco el IVA ni las retenciones: no son suyos.
 * No incluye otros gastos.
 * @param {{pedidos: Array<{id?:number, estado:string, montoComidaCentavos:number, comisionCentavos:number,
 *   tarifaClienteCentavos:number, pagoRepartidorCentavos:number, comisionEnvioCentavos:number}>,
 *   reclamosCentavos: number[]}} datos comisionCentavos: la del restaurante. reclamosCentavos: solo aprobados
 */
function calcularReporte({ pedidos, reclamosCentavos, procesadorCentavos = [], bonosCentavos: bonos = [], compensacionesCentavos: compensaciones = [], reembolsosCentavos: reembolsos = [] }) {
  const cobrados = pedidos.filter(repartidorCobra);
  const { entregados } = resumirPedidos(cobrados);
  const perdidasCancelacionCentavos = sumarMontos(
    pedidos.filter((p) => CAUSAS.includes(p.causaCancelacion)).map((p) => repartirCancelacion({ ...p, causa: p.causaCancelacion }).perdidaPedimoCentavos),
    "Cada pérdida"
  );
  // La comisión de envío es de la plataforma aunque el cliente pague con tarjeta: aquí no importa quién cobró.
  const comisionesEnvioCentavos = sumarEnvios(
    cobrados.map((p) => ({ ...p, pagadoConTarjeta: false, cuotaServicioCentavos: 0, descuentoCuponCentavos: 0, saldoUsadoCentavos: 0 }))
  ).efectivoAEntregarCentavos;
  const cuotasServicioCentavos = sumarMontos(cobrados.map((p) => p.cuotaServicioCentavos ?? 0), "Cada cuota de servicio");
  // Los paga Pedimo, en efectivo o con tarjeta. El de un pedido que se devolvió no costó nada.
  const cuponesCentavos = sumarMontos(cobrados.map((p) => p.descuentoCuponCentavos ?? 0), "Cada cupón");
  const reclamosAprobadosCentavos = sumarMontos(reclamosCentavos, "Cada reclamo");
  const bonosCentavos = sumarMontos(bonos, "Cada bono");
  const compensacionesCentavos = sumarMontos(compensaciones, "Cada compensación");
  const reembolsosCentavos = sumarMontos(reembolsos, "Cada reembolso");
  const comisionesProcesadorCentavos = sumarMontos(procesadorCentavos, "Cada comisión del procesador");
  return {
    pedidosEntregados: cobrados.filter((p) => p.estado === "ENTREGADO").length,
    canceladosCobrados: cobrados.filter((p) => p.estado !== "ENTREGADO").length,
    ventasCentavos: entregados.montoComidaCentavos,
    comisionesRestauranteCentavos: entregados.comisionCentavos,
    comisionesEnvioCentavos,
    cuotasServicioCentavos,
    cuponesCentavos,
    reclamosAprobados: reclamosCentavos.length,
    reclamosAprobadosCentavos,
    comisionesProcesadorCentavos,
    perdidasCancelacionCentavos,
    bonosCentavos,
    compensacionesCentavos,
    reembolsosCentavos,
    utilidadCentavos:
      entregados.comisionCentavos + comisionesEnvioCentavos + cuotasServicioCentavos - reclamosAprobadosCentavos - comisionesProcesadorCentavos - perdidasCancelacionCentavos - cuponesCentavos - bonosCentavos - compensacionesCentavos - reembolsosCentavos,
  };
}

module.exports = { calcularCuentaRepartidor, calcularReporte, porPagarEnCorte };
