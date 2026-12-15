// Qué productos se ven y se piden en la app del cliente, además de estar activos en el menú.
//   Alcohol: apagado en Reglas hasta que lo revise el abogado. Encendido, solo en los negocios que autorizó el administrador.
//   Quitados: el administrador retira lo que no se puede vender, como un medicamento con receta.
//   Agotados: los que llevan la cuenta de sus existencias y llegaron a 0 (src/existencias.js).
// No cambia los pedidos que registra el negocio.

/** Filtro de Prisma. El catálogo y el pedido usan el mismo: lo que no se ve no se puede pedir. */
const productosVisibles = ({ ventaAlcohol }) => ({
  activo: true,
  ocultoMotivo: null,
  AND: [{ OR: [{ existencias: null }, { existencias: { gt: 0 } }] }],
  ...(ventaAlcohol ? { OR: [{ esAlcohol: false }, { restaurante: { alcoholAutorizado: true } }] } : { esAlcohol: false }),
});

/** Por qué un producto activo no se ve en la app, para su dueño; null si se ve. @param conAlcohol el negocio puede venderlo */
function motivoNoVisible({ activo, esAlcohol, ocultoMotivo, existencias }, conAlcohol) {
  if (!activo) return null;
  if (ocultoMotivo !== null) return `Pedimo lo quitó de la app: ${ocultoMotivo}`;
  if (esAlcohol && !conAlcohol) return "No se ve en la app: tu negocio no tiene autorizado vender alcohol. Escribe a soporte";
  return existencias === 0 ? "No se ve en la app: se terminaron. Cambia cuántos quedan para volver a venderlo" : null;
}

module.exports = { motivoNoVisible, productosVisibles };
