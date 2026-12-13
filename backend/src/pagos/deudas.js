// Fichas de Mercado Pago con que un repartidor paga en tienda lo que debe. Como en los pedidos, solo cuenta lo que confirma el procesador.

const { aCentavos, aPesos } = require("../calculos/dinero");
const { leerCuenta } = require("../cuentaRepartidor");

const DIAS_FICHA = 3;
const MINIMO_FICHA_CENTAVOS = 1_000; // $10: menos no conviene por la comisión

function crearDeudas(prisma, procesador, { registrarError }) {
  return {
    /** @returns { url, venceEn }. La misma mientras siga vigente, sin pagar y por el mismo monto */
    async crearFicha({ repartidorId, montoCentavos, ahora }) {
      const vigente = await prisma.cobroDeuda.findFirst({
        where: { repartidorId, monto: aPesos(montoCentavos), pagadoEn: null, idPreferencia: { not: null }, venceEn: { gt: ahora } },
        orderBy: { id: "desc" },
      });
      if (vigente) return { url: await procesador.urlDe(vigente.idPreferencia), venceEn: vigente.venceEn };

      const venceEn = new Date(ahora.getTime() + DIAS_FICHA * 24 * 60 * 60_000);
      const cobro = await prisma.cobroDeuda.create({ data: { repartidorId, monto: aPesos(montoCentavos), venceEn, creadoEn: ahora } });
      // Si el procesador falla, la fila queda sin preferencia y nadie la puede pagar: la siguiente ficha es otra.
      const { idPreferencia, url } = await procesador.crearFicha({ deudaId: cobro.id, totalCentavos: montoCentavos, venceEn });
      await prisma.cobroDeuda.update({ where: { id: cobro.id }, data: { idPreferencia } });
      return { url, venceEn };
    },

    /**
     * Idempotente por idPago. Cuenta lo que de verdad se pagó, aunque la ficha se pague dos veces o ya deba menos:
     * el dinero llegó, y lo que sobre Pedimo se lo queda a deber.
     * @param info lo que devuelve consultarPago()
     * @returns { repartidorId, montoCentavos } si contó con este aviso; null si no
     */
    async confirmar(info, ahora) {
      if (info.estado !== "APROBADO") return null;
      if (info.moneda !== "MXN" || info.totalCentavos <= 0) {
        registrarError(`Pago ${info.idPago} de la ficha ${info.deudaId}: monto o moneda que no se esperaba`);
        return null;
      }
      const idRegistro = `pago-${info.idPago}`;
      return prisma.$transaction(async (tx) => {
        const cobro = await tx.cobroDeuda.findUnique({ where: { id: info.deudaId } });
        if (!cobro) return null;
        const { repartidorId } = cobro;
        await tx.$queryRaw`SELECT id FROM repartidores WHERE id = ${repartidorId} FOR UPDATE`;
        if (await tx.entregaEfectivo.findUnique({ where: { idRegistro } })) return null;
        const { pendienteCentavos } = (await leerCuenta(tx, repartidorId, ahora)).cuenta;
        await tx.entregaEfectivo.create({
          data: {
            repartidorId, idRegistro, fecha: ahora, metodo: "FICHA",
            montoEntregado: aPesos(info.totalCentavos), montoPendiente: aPesos(pendienteCentavos - info.totalCentavos),
          },
        });
        await tx.cobroDeuda.update({
          where: { id: cobro.id },
          data: { pagadoEn: cobro.pagadoEn ?? ahora, comisionProcesador: { increment: aPesos(info.comisionCentavos) } },
        });
        await tx.auditoria.create({
          data: {
            entidad: "CobroDeuda", entidadId: String(cobro.id), accion: "PAGADO", usuario: "sistema",
            valorNuevo: { idPago: info.idPago, repartidorId, montoCentavos: info.totalCentavos, cobradoCentavos: aCentavos(cobro.monto) },
          },
        });
        return { repartidorId, montoCentavos: info.totalCentavos };
      });
    },
  };
}

module.exports = { crearDeudas, DIAS_FICHA, MINIMO_FICHA_CENTAVOS };
