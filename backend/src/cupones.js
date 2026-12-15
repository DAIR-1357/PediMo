// Cupones en los pedidos de la app. Las reglas están en calculos/cupon.js.

const { descuentoCupon, razonSinCupon } = require("./calculos/cupon");
const { aCentavos, aPesos } = require("./calculos/dinero");
const { hashTelefono } = require("./ine");
const { ESTADOS_SIN_COBRO } = require("./pagos");
const { diaMexico } = require("./semana");

/**
 * Pedidos que gastan un uso. El cancelado o rechazado lo devuelve, salvo el de tarjeta que se cobró por causa del cliente
 * o que el administrador todavía no resuelve.
 */
const GASTA_USO = { OR: [{ estado: { notIn: ESTADOS_SIN_COBRO } }, { porResolver: true }, { causaCancelacion: "CLIENTE" }] };

const paraCalculo = (c) => ({
  tipo: c.tipo,
  montoCentavos: c.monto === null ? null : aCentavos(c.monto),
  minimoCentavos: aCentavos(c.minimoProductos),
  inicio: c.inicio,
  fin: c.fin,
  activo: c.activo,
  usosTotales: c.usosTotales,
  usosPorCliente: c.usosPorCliente,
});

function textoSinCupon(razon, { minimoCentavos, usosPorCliente }) {
  if (razon === "AGOTADO") return "Ese cupón ya se agotó";
  if (razon === "USADO") return usosPorCliente === 1 ? "Ya usaste ese cupón" : `Ya usaste ese cupón ${usosPorCliente} veces`;
  if (razon === "MINIMO") return `Ese cupón es para pedidos desde $${aPesos(minimoCentavos)} en productos`;
  return "Ese cupón no existe o ya no está vigente";
}

/** Al eliminar la cuenta: los de cupones que no han terminado, por la huella de su teléfono. En la transacción que la elimina. */
async function guardarUsosEliminados(tx, { clienteId, telefono, ahora }) {
  const usados = await tx.pedido.groupBy({ by: ["cuponId"], where: { clienteId, cupon: { fin: { gte: diaMexico(ahora) } }, ...GASTA_USO }, _count: { _all: true } });
  const hash = hashTelefono(telefono);
  for (const { cuponId, _count } of usados) {
    const usos = _count._all;
    await tx.usoCuponEliminado.upsert({ where: { hash_cuponId: { hash, cuponId } }, create: { hash, cuponId, usos }, update: { usos: { increment: usos } } });
  }
}

/** Los que hizo con cuentas que ya eliminó. */
async function usosEliminados(cliente, { clienteId, cuponId }) {
  const { telefono } = await cliente.cliente.findUnique({ where: { id: clienteId }, select: { telefono: true } });
  if (telefono === null) return 0; // al cotizar todavía puede no tenerlo; para pedir sí
  const anterior = await cliente.usoCuponEliminado.findUnique({ where: { hash_cuponId: { hash: hashTelefono(telefono), cuponId } } });
  return anterior?.usos ?? 0;
}

/**
 * @param cliente prisma o una transacción. En la transacción del pedido, con bloquear: dos clientes a la vez no comparten
 *   el último uso.
 * @param datos.codigo en mayúsculas. montoComidaCentavos: ya con promoción. promocionCentavos: lo que descontó la promoción
 * @returns {{ id:number, descuentoCentavos:number } | { error:string }} error: el texto para el cliente
 */
async function aplicarCupon(cliente, { codigo, clienteId, montoComidaCentavos, promocionCentavos, tarifaClienteCentavos, instante }, { bloquear = false } = {}) {
  if (bloquear) await cliente.$queryRaw`SELECT id FROM cupones WHERE codigo = ${codigo} FOR UPDATE`;
  const guardado = await cliente.cupon.findUnique({ where: { codigo } });
  if (!guardado) return { error: textoSinCupon("NO_VIGENTE", {}) };
  const cupon = paraCalculo(guardado);
  const usados = await cliente.pedido.count({ where: { cuponId: guardado.id, ...GASTA_USO } });
  const usadosCliente =
    (await cliente.pedido.count({ where: { cuponId: guardado.id, clienteId, ...GASTA_USO } })) + (await usosEliminados(cliente, { clienteId, cuponId: guardado.id }));
  const razon = razonSinCupon(cupon, { hoy: diaMexico(instante), usados, usadosCliente, subtotalCentavos: montoComidaCentavos + promocionCentavos });
  if (razon !== null) return { error: textoSinCupon(razon, cupon) };
  const descuentoCentavos = descuentoCupon({ ...cupon, montoComidaCentavos, tarifaClienteCentavos });
  return descuentoCentavos === 0 ? { error: "El envío ya es gratis: no necesitas el cupón" } : { id: guardado.id, descuentoCentavos };
}

module.exports = { GASTA_USO, aplicarCupon, guardarUsosEliminados, paraCalculo };
