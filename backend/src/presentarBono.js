// Un bono como lo ven el repartidor y el administrador.

const { aCentavos } = require("./calculos/dinero");

const CAMPOS_BONO = { id: true, tipo: true, monto: true, dia: true, invitado: { select: { nombre: true } } };
/** Del invitado solo el primer nombre. */
const presentarBono = (b) => ({
  id: b.id, tipo: b.tipo, montoCentavos: aCentavos(b.monto), dia: b.dia.toISOString().slice(0, 10), invitado: b.invitado?.nombre.split(" ")[0] ?? null,
});

module.exports = { CAMPOS_BONO, presentarBono };
