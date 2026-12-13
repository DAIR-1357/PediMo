// Ventas y corte semanal del restaurante. Funciones puras, en centavos enteros.
// La comisión se cobra por los pedidos que cobra el negocio (negocioCobra: los ENTREGADO y los de tarjeta cancelados ya recogidos), con el monto guardado al registrar cada pedido.

const { negocioCobra } = require("./cancelacion");

// Los de la app que esperan pago o al negocio cuentan como en curso; los rechazados, como cancelados.
const GRUPO_POR_ESTADO = Object.freeze({
  ENTREGADO: "entregados",
  PAGO_PENDIENTE: "enCurso",
  POR_CONFIRMAR: "enCurso",
  RECHAZADO: "cancelados",
  PENDIENTE: "enCurso",
  ASIGNADO: "enCurso",
  RECOGIDO: "enCurso",
  CANCELADO: "cancelados",
  DEVUELTO: "cancelados",
});

function validarCentavos(valor, nombre) {
  if (!Number.isSafeInteger(valor) || valor < 0) {
    throw new TypeError(`${nombre} debe ser un entero de centavos no negativo (recibido: ${valor})`);
  }
}

function sumar(a, b) {
  const suma = a + b;
  if (!Number.isSafeInteger(suma)) throw new RangeError("Total fuera de rango");
  return suma;
}

/**
 * Agrupa los pedidos. Solo `entregados` lleva comisión. Ahí van también los cancelados que el negocio cobra igual;
 * `canceladosCobrados` dice cuántos de ellos son.
 * @param {Array<{id?:number, estado:string, montoComidaCentavos:number, comisionCentavos:number}>} pedidos
 */
function resumirPedidos(pedidos) {
  if (!Array.isArray(pedidos)) throw new TypeError("pedidos debe ser una lista");
  const resumen = {
    entregados: { pedidos: 0, montoComidaCentavos: 0, comisionCentavos: 0 },
    enCurso: { pedidos: 0, montoComidaCentavos: 0 },
    cancelados: { pedidos: 0, montoComidaCentavos: 0 },
    canceladosCobrados: 0,
  };
  for (const p of pedidos) {
    if (!Object.hasOwn(GRUPO_POR_ESTADO, p.estado)) throw new TypeError(`Pedido ${p.id}: estado desconocido: ${p.estado}`);
    validarCentavos(p.montoComidaCentavos, `Pedido ${p.id}: montoComidaCentavos`);
    validarCentavos(p.comisionCentavos, `Pedido ${p.id}: comisionCentavos`);
    const cobra = negocioCobra(p);
    const grupo = cobra ? resumen.entregados : resumen[GRUPO_POR_ESTADO[p.estado]];
    if (cobra && p.estado !== "ENTREGADO") resumen.canceladosCobrados += 1;
    grupo.pedidos += 1;
    grupo.montoComidaCentavos = sumar(grupo.montoComidaCentavos, p.montoComidaCentavos);
    if (grupo === resumen.entregados) grupo.comisionCentavos = sumar(grupo.comisionCentavos, p.comisionCentavos);
  }
  return resumen;
}

/**
 * Neto del corte = comisión − descuentos − comida pagada con tarjeta.
 * - Positivo: el negocio paga (aPagarCentavos).
 * - Negativo: Pedimo le debe. Le paga hasta la comida cobrada con tarjeta (pagoAlNegocioCentavos), porque ese dinero
 *   lo tiene Pedimo. Lo que sobre viene de reclamos o saldo anterior y pasa al siguiente corte (saldoAFavorCentavos).
 * Nunca hay montos negativos.
 * @param descuentosCentavos reclamos aprobados más saldo anterior
 * @param comidaTarjetaCentavos comida de los pedidos entregados pagados con tarjeta
 */
function aplicarDescuentos(comisionCentavos, descuentosCentavos, comidaTarjetaCentavos = 0) {
  validarCentavos(comisionCentavos, "La comisión");
  validarCentavos(descuentosCentavos, "Los descuentos");
  validarCentavos(comidaTarjetaCentavos, "La comida pagada con tarjeta");
  const neto = comisionCentavos - descuentosCentavos - comidaTarjetaCentavos;
  const aFavor = Math.max(-neto, 0);
  const pagoAlNegocioCentavos = Math.min(aFavor, comidaTarjetaCentavos);
  return {
    comisionCentavos,
    descuentosCentavos,
    aPagarCentavos: Math.max(neto, 0),
    saldoAFavorCentavos: aFavor - pagoAlNegocioCentavos,
    comidaTarjetaCentavos,
    pagoAlNegocioCentavos,
  };
}

/**
 * Comida de los pedidos que cobra el negocio (negocioCobra) y que el cliente pagó con tarjeta: Pedimo la cobró y se la debe al negocio.
 * @param {Array<{id?:number, estado:string, montoComidaCentavos:number, pagadoConTarjeta?:boolean}>} pedidos
 */
function sumarComidaTarjeta(pedidos) {
  if (!Array.isArray(pedidos)) throw new TypeError("pedidos debe ser una lista");
  return pedidos.reduce((total, p) => {
    if (!negocioCobra(p) || p.pagadoConTarjeta !== true) return total;
    validarCentavos(p.montoComidaCentavos, `Pedido ${p.id}: montoComidaCentavos`);
    return sumar(total, p.montoComidaCentavos);
  }, 0);
}

/** @param {{pedidos:Array, descuentosCentavos?:number[]}} datos descuentos: un monto por reclamo aprobado */
function calcularCorte({ pedidos, descuentosCentavos = [] }) {
  const resumen = resumirPedidos(pedidos);
  const descuentos = descuentosCentavos.reduce((total, d) => {
    validarCentavos(d, "Cada descuento");
    return sumar(total, d);
  }, 0);
  return { ...resumen, ...aplicarDescuentos(resumen.entregados.comisionCentavos, descuentos, sumarComidaTarjeta(pedidos)) };
}

module.exports = { resumirPedidos, aplicarDescuentos, sumarComidaTarjeta, calcularCorte };
