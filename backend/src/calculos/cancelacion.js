// Pedido con tarjeta que el repartidor canceló después de recogerlo, o que el cliente no pasó a recoger al negocio.
// Funciones puras, en centavos enteros. El negocio cobra, salvo que haya sido su falla. El administrador elige la causa, y de ella depende quién lo absorbe:
//   CLIENTE: no se le devuelve el pago; el repartidor cobra su envío, su propina y su prioridad.
//   REPARTIDOR: se le devuelve al cliente, y el repartidor cubre lo que Pedimo le paga al negocio.
//   SIN_RESPONSABLE: se le devuelve al cliente, y lo absorbe Pedimo.
//   NEGOCIO: solo al recoger en el local. Se le devuelve al cliente, y el negocio no cobra ni paga comisión.
// Aparte está DESISTIO: el cliente lo canceló ya aceptado y pagó un cargo (calcularCargo, src/desistir.js). Nadie más lo absorbe.

const { aplicarPorcentaje } = require("./dinero");
const { totalCliente } = require("./montosPedido");

/** Las que elige el administrador. */
const CAUSAS = Object.freeze(["CLIENTE", "REPARTIDOR", "NEGOCIO", "SIN_RESPONSABLE"]);

/** Al recoger en el local no hay repartidor. A domicilio el negocio ya lo entregó bien al repartidor: si falló, se le cobra con un reembolso. */
const causasPosibles = ({ tipoEntrega }) => CAUSAS.filter((c) => c !== (tipoEntrega === "RECOGER" ? "REPARTIDOR" : "NEGOCIO"));

/**
 * El negocio cobra lo entregado y lo que se canceló pagado con tarjeta: ya recogido, sin que el cliente pasara por él, o con cargo al cliente.
 * Si el cliente lo recogía, espera a que se resuelva: pudo ser falla del negocio. La misma regla está en COBRABLES (src/cortes.js).
 */
const negocioCobra = (p) =>
  p.estado === "ENTREGADO" || (p.porResolver === true && p.tipoEntrega !== "RECOGER") || ((p.causaCancelacion ?? null) !== null && p.causaCancelacion !== "NEGOCIO");

/** El repartidor gana su envío, su propina y su prioridad. Si el cliente desistió, los montos ya vienen ajustados (montosCobrados). */
const repartidorCobra = (p) => p.estado === "ENTREGADO" || p.causaCancelacion === "CLIENTE" || p.causaCancelacion === "DESISTIO";

function validarCentavos(valor, nombre) {
  if (!Number.isSafeInteger(valor) || valor < 0) {
    throw new TypeError(`${nombre} debe ser un entero de centavos no negativo (recibido: ${valor})`);
  }
}

/**
 * Cómo se reparte el dinero según la causa, con los montos guardados en el pedido.
 * @returns {{devolucionClienteCentavos:number, pagoNegocioCentavos:number, pagoRepartidorCentavos:number,
 *   descuentoRepartidorCentavos:number, perdidaPedimoCentavos:number}} pagoRepartidor incluye propina y prioridad.
 *   La devolución es de todo lo que pagó, ya con su cupón descontado. La pérdida no incluye la comisión del procesador
 */
function repartirCancelacion({ causa, montoComidaCentavos, comisionCentavos, tarifaClienteCentavos, pagoRepartidorCentavos, cuotaServicioCentavos = 0, propinaCentavos = 0, cargoPrioridadCentavos = 0, descuentoCuponCentavos = 0 }) {
  if (!CAUSAS.includes(causa)) throw new TypeError(`Causa desconocida: ${causa}`);
  validarCentavos(montoComidaCentavos, "montoComidaCentavos");
  validarCentavos(comisionCentavos, "comisionCentavos");
  validarCentavos(tarifaClienteCentavos, "tarifaClienteCentavos");
  validarCentavos(pagoRepartidorCentavos, "pagoRepartidorCentavos");
  validarCentavos(cuotaServicioCentavos, "cuotaServicioCentavos");
  validarCentavos(propinaCentavos, "propinaCentavos");
  validarCentavos(cargoPrioridadCentavos, "cargoPrioridadCentavos");
  validarCentavos(descuentoCuponCentavos, "descuentoCuponCentavos");
  const ventaCentavos = montoComidaCentavos - comisionCentavos;
  validarCentavos(ventaCentavos, "El pago al negocio");
  const pagoNegocioCentavos = causa === "NEGOCIO" ? 0 : ventaCentavos;
  const porCliente = causa === "CLIENTE";
  return {
    devolucionClienteCentavos: porCliente
      ? 0
      : totalCliente({ montoComidaCentavos, tarifaClienteCentavos, cuotaServicioCentavos, propinaCentavos, cargoPrioridadCentavos, descuentoCuponCentavos }),
    pagoNegocioCentavos,
    pagoRepartidorCentavos: porCliente ? pagoRepartidorCentavos + propinaCentavos + cargoPrioridadCentavos : 0,
    descuentoRepartidorCentavos: causa === "REPARTIDOR" ? pagoNegocioCentavos : 0,
    perdidaPedimoCentavos: causa === "SIN_RESPONSABLE" ? pagoNegocioCentavos : 0,
  };
}

/**
 * Lo que paga el cliente si cancela con tarjeta un pedido ya aceptado: una parte de los productos y la cuota de servicio
 * completa. Si un repartidor ya lo tomó, también el envío. La propina y la prioridad se devuelven siempre.
 * El cupón no baja el cargo, y su uso se le devuelve.
 * @param porcentaje entero de 0 a 100: la parte de los productos
 * @returns {{productosCentavos:number, comisionCentavos:number, conEnvio:boolean, cargoCentavos:number, devolucionCentavos:number}}
 *   productos: lo que cobra el negocio, antes de su comisión. devolución: negativa si pagó menos que el cargo, por su cupón
 */
function calcularCargo({ porcentaje, conRepartidor, montoComidaCentavos, comisionCentavos, tarifaClienteCentavos, cuotaServicioCentavos, propinaCentavos, cargoPrioridadCentavos, descuentoCuponCentavos }) {
  if (!Number.isInteger(porcentaje) || porcentaje < 0 || porcentaje > 100) throw new RangeError(`El porcentaje debe ser un entero de 0 a 100: ${porcentaje}`);
  validarCentavos(montoComidaCentavos, "montoComidaCentavos");
  validarCentavos(comisionCentavos, "comisionCentavos");
  validarCentavos(tarifaClienteCentavos, "tarifaClienteCentavos");
  validarCentavos(cuotaServicioCentavos, "cuotaServicioCentavos");
  const pagado = totalCliente({ montoComidaCentavos, tarifaClienteCentavos, cuotaServicioCentavos, propinaCentavos, cargoPrioridadCentavos, descuentoCuponCentavos });
  const productosCentavos = aplicarPorcentaje(montoComidaCentavos, porcentaje * 100);
  const cargoCentavos = productosCentavos + cuotaServicioCentavos + (conRepartidor ? tarifaClienteCentavos : 0);
  return {
    productosCentavos,
    comisionCentavos: aplicarPorcentaje(comisionCentavos, porcentaje * 100),
    conEnvio: conRepartidor,
    cargoCentavos,
    devolucionCentavos: pagado - cargoCentavos,
  };
}

module.exports = { calcularCargo, CAUSAS, causasPosibles, negocioCobra, repartidorCobra, repartirCancelacion };
