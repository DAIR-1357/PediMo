// Existencias y horario de un producto del menú. Solo cuentan en los pedidos de la app.
//   Existencias: null es sin límite; en 0 no se ve en la app. Se descuentan al pedir y regresan si el pedido se rechaza o se
//   cancela sin cargo antes de recogerlo. Lo que se quitó por agotado no regresa.
//   Horario: el formato de src/horario.js. En uno programado cuenta la hora de entrega.

const { ErrorEntrada } = require("./entrada");
const { dentroDeHorario, rangosDelDia } = require("./horario");

/** Al cliente se le dice cuántos quedan solo si ya son pocos. */
const POCOS = 10;
const quedanPocos = ({ existencias }) => (existencias !== null && existencias <= POCOS ? existencias : null);

const comoNegocio = ({ horario }) => ({ horario, fechasEspeciales: null });

const seVendeA = (producto, instante) => producto.horario === null || dentroDeHorario(comoNegocio(producto), instante);

/** "Hoy de 08:00 a 12:00" | "Hoy no se vende", para uno con horario. */
function textoHorario(producto, instante) {
  const rangos = rangosDelDia(comoNegocio(producto), 0, instante);
  return rangos.length === 0 ? "Hoy no se vende" : `Hoy de ${rangos.map(([abre, cierra]) => `${abre} a ${cierra}`).join(" y de ")}`;
}

/** @param horas a las que se puede programar hoy. @returns null si se vende ahora; si no, cuándo, y si alcanza a programarse */
function fueraDeHorario(producto, instante, horas) {
  if (seVendeA(producto, instante)) return null;
  return { texto: textoHorario(producto, instante), programable: horas.some((h) => seVendeA(producto, h)) };
}

/** Cuántos se piden de cada producto: el mismo con otras opciones va en otro renglón. @returns [[productoId, cantidad]] en orden */
function sumarCantidades(renglones) {
  const total = new Map();
  for (const { productoId, cantidad } of renglones) total.set(productoId, (total.get(productoId) ?? 0) + cantidad);
  return [...total].sort(([a], [b]) => a - b);
}

/** @param menu productos con id, nombre y existencias */
function exigirExistencias(menu, renglones) {
  const porId = new Map(menu.map((p) => [p.id, p]));
  for (const [productoId, cantidad] of sumarCantidades(renglones)) {
    const { nombre, existencias } = porId.get(productoId);
    if (existencias === null || existencias >= cantidad) continue;
    throw new ErrorEntrada(existencias === 0 ? `${nombre} se agotó. Quítalo para pedir lo demás` : `Solo quedan ${existencias} de ${nombre}. Cambia la cantidad`, 409, { productoId });
  }
}

/** Bloquea esos productos, siempre en el mismo orden para que dos pedidos no se esperen entre sí. */
const bloquearProductos = (tx, ids) =>
  tx.$queryRaw`SELECT id, nombre, existencias FROM productos_menu WHERE id = ANY(${ids}) ORDER BY id FOR NO KEY UPDATE`;

/**
 * Descuenta lo de un pedido recién creado, en su misma transacción y después de crearlo: crearlo bloquea al negocio, y al
 * negocio se le bloquea siempre antes que a sus productos. Si no alcanza, no se crea.
 * @param renglones del pedido, con id
 */
async function apartarExistencias(tx, renglones) {
  const cantidades = sumarCantidades(renglones);
  const menu = await bloquearProductos(tx, cantidades.map(([id]) => id));
  exigirExistencias(menu, renglones);
  const contados = new Set(menu.filter((p) => p.existencias !== null).map((p) => p.id));
  for (const [id, cantidad] of cantidades) {
    if (contados.has(id)) await tx.productoMenu.update({ where: { id }, data: { existencias: { decrement: cantidad } } });
  }
  for (const { id, productoId, cantidad } of renglones) {
    if (contados.has(productoId)) await tx.pedidoProducto.update({ where: { id }, data: { apartados: cantidad } });
  }
}

/** El pedido ya no se hará. Con el pedido bloqueado por quien lo cancela. Repetirlo no regresa de más. */
async function regresarExistencias(tx, pedidoId) {
  const apartados = await tx.pedidoProducto.findMany({ where: { pedidoId, apartados: { gt: 0 } }, select: { productoId: true, apartados: true } });
  if (apartados.length === 0) return;
  const cantidades = sumarCantidades(apartados.map((p) => ({ productoId: p.productoId, cantidad: p.apartados })));
  await bloquearProductos(tx, cantidades.map(([id]) => id));
  for (const [id, cantidad] of cantidades) {
    // Si mientras tanto el negocio dejó de llevar la cuenta, sigue sin límite.
    await tx.productoMenu.updateMany({ where: { id, existencias: { not: null } }, data: { existencias: { increment: cantidad } } });
  }
  await tx.pedidoProducto.updateMany({ where: { pedidoId }, data: { apartados: 0 } });
}

module.exports = { apartarExistencias, exigirExistencias, fueraDeHorario, quedanPocos, regresarExistencias, seVendeA, textoHorario };
