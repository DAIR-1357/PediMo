// Pedidos de un periodo para el contador del negocio. Sin datos de los clientes: no los necesita.

const { negocioCobra } = require("../calculos/cancelacion");
const { aCentavos, aPesos } = require("../calculos/dinero");
const { montosCobrados } = require("../desistir");
const { fechaISO } = require("../entrada");
const { aCsv } = require("./csv");

const TITULOS = ["Pedido", "Día", "Origen", "Entrega", "Pago", "Estado", "Productos", "Venta cobrada", "Comisión de Pedimo", "Venta menos comisión"];
const ORIGENES = { APP: "App", NEGOCIO: "Registrado por ti" };
const ENTREGAS = { ENVIO: "A domicilio", RECOGER: "Recoger en el local" };
const PAGOS = { EFECTIVO: "Efectivo", TARJETA: "Tarjeta" };
const ESTADOS = { POR_CONFIRMAR: "Por aceptar", PENDIENTE: "En curso", ASIGNADO: "En curso", RECOGIDO: "En curso", ENTREGADO: "Entregado", CANCELADO: "Cancelado", RECHAZADO: "Rechazado", DEVUELTO: "Devuelto" };

/** Venta cobrada, comisión y lo que queda: en 0 si el pedido no se cobró, con las mismas reglas del corte. */
function fila(p) {
  const cobrado = negocioCobra(p) ? montosCobrados(p) : { montoComidaCentavos: 0, comisionCentavos: 0 };
  return [
    p.id, fechaISO(p.dia), ORIGENES[p.origen], ENTREGAS[p.tipoEntrega], p.pagadoAnticipado ? "Transferencia" : PAGOS[p.metodoPago], ESTADOS[p.estado] ?? p.estado,
    aPesos(aCentavos(p.montoComida)), aPesos(cobrado.montoComidaCentavos), aPesos(cobrado.comisionCentavos), aPesos(cobrado.montoComidaCentavos - cobrado.comisionCentavos),
  ];
}

const pedidosCsv = (pedidos) => aCsv([TITULOS, ...pedidos.map(fila)]);

module.exports = { pedidosCsv };
