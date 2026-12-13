// Pedidos de la app que se quedaron esperando. Corre cada minuto (index.js).
//   POR_CONFIRMAR sin respuesta del negocio en Parametros.minutosRespuestaNegocio: RECHAZADO (y reembolso si pagó con tarjeta).
//   PAGO_PENDIENTE por más de MINUTOS_PAGO: CANCELADO. No hubo cobro: no hay nada que reembolsar.

const { cargarParametros } = require("./configuracion");
const { rechazarPedidoApp } = require("./rutas/pedidosAppRestaurante");

const MINUTOS_PAGO = 30;
const CADA_MS = 60_000;
const REEMBOLSOS_CADA_MS = 10 * 60_000;
const MOTIVO_SIN_RESPUESTA = "El negocio no respondió a tiempo";
const MOTIVO_SIN_PAGO = "No se completó el pago";

/** @returns { rechazados: pedido[], cancelados: pedido[] } para avisar a las pantallas */
async function vencerPedidos(prisma, ahora, { pagos = null } = {}) {
  const { minutosRespuestaNegocio } = await cargarParametros(prisma, ahora);
  // actualizadoEn: cuando pasó a POR_CONFIRMAR (al crearlo, o al aprobarse el pago con tarjeta).
  const limiteNegocio = new Date(ahora.getTime() - minutosRespuestaNegocio * 60_000);
  const sinRespuesta = await prisma.pedido.findMany({
    where: { estado: "POR_CONFIRMAR", actualizadoEn: { lte: limiteNegocio } },
    select: { id: true },
  });
  const rechazados = [];
  for (const { id } of sinRespuesta) {
    const pedido = await prisma.$transaction((tx) =>
      rechazarPedidoApp(tx, { pedidoId: id, motivo: MOTIVO_SIN_RESPUESTA, usuario: "sistema" })
    );
    if (!pedido) continue; // El negocio respondió mientras tanto
    if (pagos && pedido.metodoPago === "TARJETA") await pagos.reembolsarPedido(pedido.id);
    rechazados.push(pedido);
  }

  const limitePago = new Date(ahora.getTime() - MINUTOS_PAGO * 60_000);
  const sinPago = await prisma.pedido.findMany({ where: { estado: "PAGO_PENDIENTE", creadoEn: { lte: limitePago } }, select: { id: true } });
  const cancelados = [];
  for (const { id } of sinPago) {
    const { count } = await prisma.pedido.updateMany({
      where: { id, estado: "PAGO_PENDIENTE" },
      data: { estado: "CANCELADO", motivoCancelacion: MOTIVO_SIN_PAGO },
    });
    if (count > 0) cancelados.push(await prisma.pedido.findUnique({ where: { id } }));
  }
  return { rechazados, cancelados };
}

function iniciarVencimientos(prisma, { pagos = null, tiempoReal = null, alRechazar = () => {} } = {}) {
  const ciclo = async () => {
    try {
      const { rechazados, cancelados } = await vencerPedidos(prisma, new Date(), { pagos });
      for (const p of [...rechazados, ...cancelados]) tiempoReal?.avisarPedido(p);
      for (const p of rechazados) alRechazar(p);
    } catch (e) {
      console.error(`Vencimientos: ${e.name}${e.code ? ` ${e.code}` : ""}`);
    }
  };
  setInterval(ciclo, CADA_MS).unref();

  // Reembolsos que fallaron en su momento, o que no se intentaron porque el servidor se reinició.
  if (!pagos) return;
  const reembolsos = () => pagos.reintentarReembolsos().catch((e) => console.error(`Reembolsos: ${e.name}${e.code ? ` ${e.code}` : ""}`));
  reembolsos();
  setInterval(reembolsos, REEMBOLSOS_CADA_MS).unref();
}

module.exports = { vencerPedidos, iniciarVencimientos, MINUTOS_PAGO, MOTIVO_SIN_RESPUESTA, MOTIVO_SIN_PAGO };
