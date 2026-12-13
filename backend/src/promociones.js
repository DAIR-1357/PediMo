// Promociones vigentes de uno o varios negocios, para el catálogo y los pedidos de la app.

const { aCentavos } = require("./calculos/dinero");
const { sumarDescuento } = require("./calculos/promocion");
const { diaMexico } = require("./semana");

/**
 * @returns {Promise<Map<number, Array<{porcentaje, todoElMenu, productoIds}>>>} por negocio; sin promociones no tiene entrada
 */
async function promocionesVigentes(cliente, restauranteIds, instante) {
  const dia = diaMexico(instante);
  const promociones = await cliente.promocion.findMany({
    where: { restauranteId: { in: restauranteIds }, activa: true, inicio: { lte: dia }, fin: { gte: dia } },
    select: { restauranteId: true, porcentaje: true, todoElMenu: true, productos: { where: { activo: true }, select: { id: true } } },
  });
  const porNegocio = new Map();
  for (const { restauranteId, porcentaje, todoElMenu, productos } of promociones) {
    // Si todos sus productos están desactivados, no hay nada que anunciar.
    if (!todoElMenu && productos.length === 0) continue;
    if (!porNegocio.has(restauranteId)) porNegocio.set(restauranteId, []);
    porNegocio.get(restauranteId).push({ porcentaje, todoElMenu, productoIds: productos.map((p) => p.id) });
  }
  return porNegocio;
}

/** Precios guardados en un renglón del pedido. */
const preciosGuardados = (x) => ({
  precioCentavos: aCentavos(x.precioUnitario),
  precioListaCentavos: x.precioLista === null ? null : aCentavos(x.precioLista),
  cantidad: x.cantidad,
});
const descuentoDelPedido = (p) => sumarDescuento(p.productos.map(preciosGuardados));

module.exports = { promocionesVigentes, preciosGuardados, descuentoDelPedido };
