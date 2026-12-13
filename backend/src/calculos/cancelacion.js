// Pedido con tarjeta que el repartidor canceló después de recogerlo, o que el cliente no pasó a recoger al negocio.
// Funciones puras, en centavos enteros. El negocio ya hizo su parte: cobra siempre. El administrador elige la causa, y de ella depende quién lo absorbe:
//   CLIENTE: no se le devuelve el pago; el repartidor cobra su envío, su propina y su prioridad.
//   REPARTIDOR: se le devuelve al cliente, y el repartidor cubre lo que Pedimo le paga al negocio.
//   SIN_RESPONSABLE: se le devuelve al cliente, y lo absorbe Pedimo.

const { totalCliente } = require("./montosPedido");

const CAUSAS = Object.freeze(["CLIENTE", "REPARTIDOR", "SIN_RESPONSABLE"]);

/** En los que se recogen en el negocio no hay repartidor. */
const causasPosibles = ({ tipoEntrega }) => (tipoEntrega === "RECOGER" ? CAUSAS.filter((c) => c !== "REPARTIDOR") : CAUSAS);

/** El negocio cobra lo entregado y lo que se canceló pagado con tarjeta y con el producto ya recogido, o sin que el cliente pasara por él. */
const negocioCobra = (p) => p.estado === "ENTREGADO" || p.porResolver === true || (p.causaCancelacion ?? null) !== null;

/** El repartidor gana su envío, su propina y su prioridad. */
const repartidorCobra = (p) => p.estado === "ENTREGADO" || p.causaCancelacion === "CLIENTE";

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
  const pagoNegocioCentavos = montoComidaCentavos - comisionCentavos;
  validarCentavos(pagoNegocioCentavos, "El pago al negocio");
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

module.exports = { CAUSAS, causasPosibles, negocioCobra, repartidorCobra, repartirCancelacion };
