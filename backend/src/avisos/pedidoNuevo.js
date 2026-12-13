// Aviso de pedido nuevo a los repartidores que pueden tomarlo.

const { puedeTomarPorDeuda } = require("../calculos/deuda");
const { aPesos } = require("../calculos/dinero");
const { montosPedido } = require("../calculos/montosPedido");
const { CAMPOS_CAPITAL, calcularDisponible, capitalRequerido } = require("../capitalRepartidor");
const { leerDeuda } = require("../deudaRepartidor");
const { ESTADOS_ACTIVOS, MAX_PEDIDOS_ACTIVOS } = require("../limites");

/** Teléfonos con sesión vigente en la app, de repartidores que ahora mismo podrían tomar este pedido. */
async function buscarTelefonos(prisma, pedido, ahora, excepto) {
  const sesiones = await prisma.sesion.findMany({
    where: {
      origen: "APP",
      tokenPush: { not: null },
      expiraEn: { gt: ahora },
      credencial: { repartidor: { estado: "ACTIVO", perfilPendiente: false, ...(excepto ? { id: { not: excepto } } : {}), disponibleHasta: { gt: ahora } } },
    },
    select: {
      tokenPush: true,
      credencial: { select: { repartidor: { select: { id: true, capitalMaximo: true, pedidos: { where: { estado: { in: ESTADOS_ACTIVOS } }, select: CAMPOS_CAPITAL } } } } },
    },
  });
  const puedeTomarlo = ({ capitalMaximo, pedidos }) =>
    pedidos.length < MAX_PEDIDOS_ACTIVOS && capitalRequerido(pedido) <= calcularDisponible(capitalMaximo, pedidos);
  const telefonos = [];
  for (const { tokenPush, credencial: { repartidor } } of sesiones) {
    if (!puedeTomarlo(repartidor)) continue;
    if (pedido.metodoPago !== "TARJETA" && !puedeTomarPorDeuda(pedido, await leerDeuda(prisma, repartidor.id, ahora))) continue;
    telefonos.push(tokenPush);
  }
  return telefonos;
}

/**
 * Nunca lanza: el pedido ya está guardado y se ve en la lista aunque el aviso falle. No se reintenta.
 * @param excepto id del repartidor que lo acaba de soltar
 * El texto sale en la pantalla bloqueada: no lleva datos del cliente.
 */
async function avisarPedidoNuevo(prisma, enviar, { pedido, negocio, ahora, titulo = "Pedido nuevo", excepto = null, registrarError = console.error }) {
  try {
    const telefonos = await buscarTelefonos(prisma, pedido, ahora, excepto);
    const aviso = { titulo, texto: `${negocio}. Ganas $${aPesos(montosPedido(pedido).gananciaRepartidorCentavos)}` };
    const resultados = await Promise.allSettled(telefonos.map((tokenPush) => enviar({ ...aviso, tokenPush })));
    const fallas = resultados.map((r, i) => ({ error: r.reason, tokenPush: telefonos[i] })).filter((f) => f.error);
    const inservibles = fallas.filter((f) => f.error.inservible).map((f) => f.tokenPush);
    if (inservibles.length > 0) await prisma.sesion.updateMany({ where: { tokenPush: { in: inservibles } }, data: { tokenPush: null } });
    for (const { error } of fallas) if (!error.inservible) registrarError(`Aviso del pedido ${pedido.id}: ${error.message}`);
  } catch (error) {
    registrarError(`Aviso del pedido ${pedido.id}: ${error.name}`);
  }
}

module.exports = { avisarPedidoNuevo };
