// Cuenta del repartidor y reporte de la plataforma. Funciones puras, en centavos enteros.

const { calcularCierreDia } = require("./cierre");
const { resumirPedidos } = require("./corte");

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
    entregados.map((p) => ({ ...p, totalCobradoCentavos: p.montoComidaCentavos + p.tarifaClienteCentavos }))
  );
}

/**
 * Cuenta acumulada de un repartidor. Solo los pedidos ENTREGADO dan ganancia y comisión.
 * - capitalUsadoCentavos: comida de los pedidos RECOGIDO, que ya pagó y todavía no cobra.
 * - pendienteCentavos: comisión de envío generada menos la entregada. Negativo si la plataforma le debe
 *   (comisiones de envío negativas, decisión de E1).
 * @param {{pedidos: Array<{id?:number, estado:string, montoComidaCentavos:number, tarifaClienteCentavos:number,
 *   pagoRepartidorCentavos:number, comisionEnvioCentavos:number}>, entregasCentavos: number[]}} datos
 */
function calcularCuentaRepartidor({ pedidos, entregasCentavos }) {
  const entregados = pedidos.filter((p) => p.estado === "ENTREGADO");
  const envios = sumarEnvios(entregados);
  const comisionEntregadaCentavos = sumarMontos(entregasCentavos, "Cada entrega");
  return {
    pedidosEntregados: entregados.length,
    pedidosActivos: pedidos.filter((p) => p.estado === "ASIGNADO" || p.estado === "RECOGIDO").length,
    gananciaCentavos: envios.gananciasCentavos,
    comisionGeneradaCentavos: envios.efectivoAEntregarCentavos,
    comisionEntregadaCentavos,
    pendienteCentavos: envios.efectivoAEntregarCentavos - comisionEntregadaCentavos,
    capitalUsadoCentavos: sumarMontos(
      pedidos.filter((p) => p.estado === "RECOGIDO").map((p) => p.montoComidaCentavos),
      "El monto de la comida"
    ),
  };
}

/**
 * Reporte de un periodo. Solo cuentan los pedidos ENTREGADO.
 * Utilidad = comisiones de restaurante + comisiones de envío - reclamos aprobados. No incluye gastos.
 * @param {{pedidos: Array<{id?:number, estado:string, montoComidaCentavos:number, comisionCentavos:number,
 *   tarifaClienteCentavos:number, pagoRepartidorCentavos:number, comisionEnvioCentavos:number}>,
 *   reclamosCentavos: number[]}} datos comisionCentavos: la del restaurante. reclamosCentavos: solo aprobados
 */
function calcularReporte({ pedidos, reclamosCentavos }) {
  const { entregados } = resumirPedidos(pedidos);
  const comisionesEnvioCentavos = sumarEnvios(pedidos.filter((p) => p.estado === "ENTREGADO")).efectivoAEntregarCentavos;
  const reclamosAprobadosCentavos = sumarMontos(reclamosCentavos, "Cada reclamo");
  return {
    pedidosEntregados: entregados.pedidos,
    ventasCentavos: entregados.montoComidaCentavos,
    comisionesRestauranteCentavos: entregados.comisionCentavos,
    comisionesEnvioCentavos,
    reclamosAprobados: reclamosCentavos.length,
    reclamosAprobadosCentavos,
    utilidadCentavos: entregados.comisionCentavos + comisionesEnvioCentavos - reclamosAprobadosCentavos,
  };
}

module.exports = { calcularCuentaRepartidor, calcularReporte };
