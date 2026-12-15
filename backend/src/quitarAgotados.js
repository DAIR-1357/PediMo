// El negocio quita lo agotado al aceptar un pedido de la app. Solo si el cliente lo permitió al pedir y queda algo que mandar.
// Los montos del pedido se guardan ya sin eso (src/calculos/quitarProductos.js): el corte, la cuenta del repartidor y una cancelación
// posterior salen de ahí. Pedido.quitados guarda qué se quitó. Lo que toca de la tarjeta lo devuelve src/pagos después de guardar.

const { aCentavos, aPesos, porcentajeABasePuntos } = require("./calculos/dinero");
const { quitarProductos } = require("./calculos/quitarProductos");
const { montosPedido } = require("./calculos/montosPedido");
const { ErrorEntrada, ID_MAXIMO } = require("./entrada");
const { INCLUIR_ELEGIDAS, presentarElegidas } = require("./opciones");

/** Ids de los renglones del pedido. Sin la lista (versiones anteriores de la app) no se quita nada. */
function leerQuitar(lista = []) {
  if (!Array.isArray(lista) || lista.some((id) => !Number.isInteger(id) || id <= 0 || id > ID_MAXIMO)) throw new ErrorEntrada("Los productos agotados no son válidos");
  return [...new Set(lista)];
}

/**
 * Dentro de la transacción que acepta, con el pedido ya bloqueado.
 * @param ids renglones por quitar; al menos uno
 * @returns lo que se guardó en Pedido.quitados
 */
async function quitarAgotados(tx, { pedidoId, ids, usuario }) {
  const pedido = await tx.pedido.findUnique({
    where: { id: pedidoId },
    include: { restaurante: { select: { comisionPorcentaje: true } }, productos: { include: { producto: { select: { nombre: true, esAlcohol: true } }, ...INCLUIR_ELEGIDAS }, orderBy: { id: "asc" } } },
  });
  if (!pedido.quitarAgotados) throw new ErrorEntrada("El cliente pidió que se cancele si algo se agotó. Rechaza el pedido", 409);
  const fuera = pedido.productos.filter((p) => ids.includes(p.id));
  const quedan = pedido.productos.filter((p) => !ids.includes(p.id));
  if (fuera.length !== ids.length) throw new ErrorEntrada("El pedido cambió. Vuelve a abrirlo", 409);
  const renglon = (p) => ({ precioCentavos: aCentavos(p.precioUnitario), cantidad: p.cantidad });
  if (!quedan.some((p) => aCentavos(p.precioUnitario) > 0)) throw new ErrorEntrada("No queda nada que mandar. Rechaza el pedido", 409);

  const nuevos = quitarProductos({ montos: montosPedido(pedido), quedan: quedan.map(renglon), comisionPb: porcentajeABasePuntos(pedido.restaurante.comisionPorcentaje) });
  const conTarjeta = pedido.metodoPago === "TARJETA";
  const quitados = {
    productos: fuera.map((p) => ({ nombre: p.producto.nombre, ...renglon(p), opciones: presentarElegidas(p) })),
    diferenciaCentavos: nuevos.diferenciaCentavos,
    aTarjetaCentavos: conTarjeta ? nuevos.aPagoCentavos : 0,
    aSaldoCentavos: nuevos.aSaldoCentavos,
  };
  await tx.pedidoProducto.deleteMany({ where: { pedidoId, id: { in: ids } } }); // sus opciones se van con ellos
  await tx.pedido.update({
    where: { id: pedidoId },
    data: {
      quitados,
      montoComida: aPesos(nuevos.montoComidaCentavos),
      comisionRestaurante: aPesos(nuevos.comisionCentavos),
      descuentoCupon: aPesos(nuevos.descuentoCuponCentavos),
      saldoUsado: aPesos(nuevos.saldoUsadoCentavos), // lo que ya no usó vuelve a estar disponible (src/saldoCliente.js)
      // Si lo que se quitó era el alcohol, ya no se pide identificación.
      ...(fuera.some((p) => p.producto.esAlcohol) && !quedan.some((p) => p.producto.esAlcohol) ? { requiereEdad: false } : {}),
    },
  });
  if (quitados.aTarjetaCentavos > 0) await tx.pago.update({ where: { pedidoId }, data: { quitado: aPesos(quitados.aTarjetaCentavos) } });
  await tx.auditoria.create({
    data: {
      entidad: "Pedido", entidadId: String(pedidoId), accion: "AGOTADOS QUITADOS", usuario,
      valorAnterior: { montoComida: pedido.montoComida, comisionRestaurante: pedido.comisionRestaurante, descuentoCupon: pedido.descuentoCupon, saldoUsado: pedido.saldoUsado },
      valorNuevo: { ...quitados, montoComidaCentavos: nuevos.montoComidaCentavos, comisionCentavos: nuevos.comisionCentavos },
    },
  });
  return quitados;
}

module.exports = { leerQuitar, quitarAgotados };
