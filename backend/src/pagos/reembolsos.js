// Devuelve a la tarjeta los reembolsos de un pedido ya cobrado (src/reembolsos.js). Varios del mismo pago se van acumulando.

const { aCentavos, aPesos } = require("../calculos/dinero");

/** @param devolverHasta (idPago, centavos) => Promise: deja devuelto ese total acumulado. Repetirlo no devuelve de más */
function crearReembolsos(prisma, { devolverHasta, registrarError }) {
  // Los de un mismo pedido van uno por uno: los dos leerían lo devuelto antes de que el otro termine.
  const enCurso = new Map();

  async function completar(pedidoId) {
    const pago = await prisma.pago.findUnique({ where: { pedidoId } });
    if (!pago?.idPago) return false;
    const pendientes = await prisma.reembolso.findMany({ where: { pedidoId, hechoEn: null }, orderBy: { id: "asc" } });
    if (pendientes.length === 0) return true;
    const ids = pendientes.map((r) => r.id);
    const { _sum } = await prisma.reembolso.aggregate({ where: { pedidoId, OR: [{ hechoEn: { not: null } }, { id: { in: ids } }] }, _sum: { montoTarjeta: true } });
    const totalCentavos = aCentavos(_sum.montoTarjeta);
    await devolverHasta(pago.idPago, aCentavos(pago.quitado) + totalCentavos); // quitado: lo que ya se le debía por productos agotados
    await prisma.$transaction([
      prisma.reembolso.updateMany({ where: { id: { in: ids } }, data: { hechoEn: new Date() } }),
      prisma.pago.update({ where: { id: pago.id }, data: { montoDevuelto: aPesos(totalCentavos) } }),
      prisma.auditoria.create({
        data: { entidad: "Pago", entidadId: String(pago.id), accion: "REEMBOLSO POR REPORTE", valorNuevo: { pedidoId, idPago: pago.idPago, totalDevueltoCentavos: totalCentavos, reembolsos: ids }, usuario: "sistema" },
      }),
    ]);
    return true;
  }

  return {
    /** Nunca lanza: si el procesador falla, quedan pendientes y reintentar() los repite. @returns true si quedaron devueltos */
    async devolver(pedidoId) {
      const turno = (enCurso.get(pedidoId) ?? Promise.resolve()).then(() => completar(pedidoId)).catch((error) => {
        registrarError(`Reembolso por reporte del pedido ${pedidoId}: ${error.message}`);
        return false;
      });
      enCurso.set(pedidoId, turno);
      const hecho = await turno;
      if (enCurso.get(pedidoId) === turno) enCurso.delete(pedidoId);
      return hecho;
    },
    async reintentar() {
      const pedidos = await prisma.reembolso.findMany({ where: { hechoEn: null }, select: { pedidoId: true }, distinct: ["pedidoId"] });
      for (const { pedidoId } of pedidos) await this.devolver(pedidoId);
    },
  };
}

module.exports = { crearReembolsos };
