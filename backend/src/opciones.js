// Grupos de opciones de un producto y las que eligió el cliente: cómo se leen y se presentan. Las reglas están en calculos/opciones.js.

const { aCentavos } = require("./calculos/dinero");

const ORDEN = [{ orden: "asc" }, { id: "asc" }];

/** Para el include de un producto: solo lo que se puede elegir hoy. */
const INCLUIR_GRUPOS = {
  grupos: { where: { activo: true }, orderBy: ORDEN, include: { opciones: { where: { activo: true }, orderBy: ORDEN } } },
};

const presentarGrupos = (producto) =>
  producto.grupos.map((g) => ({
    id: g.id,
    nombre: g.nombre,
    minimo: g.minimo,
    maximo: g.maximo,
    opciones: g.opciones.map((o) => ({ id: o.id, nombre: o.nombre, precioExtraCentavos: aCentavos(o.precioExtra) })),
  }));

/** Para el include de un renglón del pedido. */
const INCLUIR_ELEGIDAS = { opciones: { orderBy: { id: "asc" } } };

const presentarElegidas = (renglon) =>
  renglon.opciones.map((o) => ({ opcionId: o.opcionId, grupo: o.grupo, nombre: o.nombre, precioExtraCentavos: aCentavos(o.precioExtra) }));

module.exports = { INCLUIR_GRUPOS, INCLUIR_ELEGIDAS, presentarGrupos, presentarElegidas };
