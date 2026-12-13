// Pedido con tarjeta que el repartidor canceló después de recogerlo. Funciones puras, en centavos enteros.
// El negocio ya entregó los productos: cobra siempre. El administrador elige la causa, y de ella depende quién lo absorbe:
//   CLIENTE: no se le devuelve el pago; el repartidor cobra su envío y su propina.
//   REPARTIDOR: se le devuelve al cliente, y el repartidor cubre lo que Pedimo le paga al negocio.
//   SIN_RESPONSABLE: se le devuelve al cliente, y lo absorbe Pedimo.

const { totalCliente } = require("./montosPedido");

const CAUSAS = Object.freeze(["CLIENTE", "REPARTIDOR", "SIN_RESPONSABLE"]);

/** El negocio cobra lo entregado y lo que se canceló con el producto ya recogido y pagado con tarjeta. */
const negocioCobra = (p) => p.estado === "ENTREGADO" || p.porResolver === true || (p.causaCancelacion ?? null) !== null;

/** El repartidor gana su envío y su propina. */
const repartidorCobra = (p) => p.estado === "ENTREGADO" || p.causaCancelacion === "CLIENTE";

function validarCentavos(valor, nombre) {
  if (!Number.isSafeInteger(valor) || valor < 0) {
    throw new TypeError(`${nombre} debe ser un entero de centavos no negativo (recibido: ${valor})`);
  }
}

/**
 * Cómo se reparte el dinero según la causa, con los montos guardados en el pedido.
 * @returns {{devolucionClienteCentavos:number, pagoNegocioCentavos:number, pagoRepartidorCentavos:number,
 *   descuentoRepartidorCentavos:number, perdidaPedimoCentavos:number}} pagoRepartidor incluye la propina.
 *   La devolución es de todo lo que pagó. La pérdida no incluye la comisión del procesador
 */
function repartirCancelacion({ causa, montoComidaCentavos, comisionCentavos, tarifaClienteCentavos, pagoRepartidorCentavos, cuotaServicioCentavos = 0, propinaCentavos = 0 }) {
  if (!CAUSAS.includes(causa)) throw new TypeError(`Causa desconocida: ${causa}`);
  validarCentavos(montoComidaCentavos, "montoComidaCentavos");
  validarCentavos(comisionCentavos, "comisionCentavos");
  validarCentavos(tarifaClienteCentavos, "tarifaClienteCentavos");
  validarCentavos(pagoRepartidorCentavos, "pagoRepartidorCentavos");
  validarCentavos(cuotaServicioCentavos, "cuotaServicioCentavos");
  validarCentavos(propinaCentavos, "propinaCentavos");
  const pagoNegocioCentavos = montoComidaCentavos - comisionCentavos;
  validarCentavos(pagoNegocioCentavos, "El pago al negocio");
  const porCliente = causa === "CLIENTE";
  return {
    devolucionClienteCentavos: porCliente ? 0 : totalCliente({ montoComidaCentavos, tarifaClienteCentavos, cuotaServicioCentavos, propinaCentavos }),
    pagoNegocioCentavos,
    pagoRepartidorCentavos: porCliente ? pagoRepartidorCentavos + propinaCentavos : 0,
    descuentoRepartidorCentavos: causa === "REPARTIDOR" ? pagoNegocioCentavos : 0,
    perdidaPedimoCentavos: causa === "SIN_RESPONSABLE" ? pagoNegocioCentavos : 0,
  };
}

module.exports = { CAUSAS, negocioCobra, repartidorCobra, repartirCancelacion };
