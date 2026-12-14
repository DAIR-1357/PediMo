// Reporte de ventas, comisiones y utilidad de un periodo.

const { ErrorEntrada, fechaISO, leerDia } = require("../../entrada");
const { diaMexico, sumarDias } = require("../../semana");
const { calcularReporte } = require("../../calculos/reporte");
const { aCentavos } = require("../../calculos/dinero");
const { CAMPOS_COBRO, montosCobrados } = require("../../desistir");

const MAX_DIAS = 366;

function registrarReportes(router, prisma) {
  // Ambos días incluidos. Los pedidos cuentan por su día; los reclamos, por el día en que se crearon (hora de México).
  router.get("/reportes", async (req, res) => {
    const desde = leerDia(req.query.desde);
    const hasta = leerDia(req.query.hasta);
    if (hasta < desde) throw new ErrorEntrada("hasta no puede ser anterior a desde");
    if (hasta >= sumarDias(desde, MAX_DIAS)) throw new ErrorEntrada(`El periodo máximo es de ${MAX_DIAS} días`);

    const [pedidos, reclamos, bonos, fichas, reembolsos, impuestos] = await Promise.all([
      prisma.pedido.findMany({
        where: { dia: { gte: desde, lte: hasta }, OR: [{ estado: "ENTREGADO" }, { causaCancelacion: { not: null } }, { compensacion: { gt: 0 } }] },
        select: { ...CAMPOS_COBRO, id: true, estado: true, compensacion: true, pago: { select: { estado: true, comisionProcesador: true } } },
      }),
      // creadoEn es un instante: se trae un margen y se filtra abajo por el día en México.
      prisma.reclamo.findMany({
        where: { estado: "APROBADO", creadoEn: { gte: desde, lt: sumarDias(hasta, 2) } },
        select: { montoDescontar: true, creadoEn: true },
      }),
      prisma.bonoRepartidor.findMany({ where: { dia: { gte: desde, lte: hasta } }, select: { monto: true } }),
      // Fichas con que los repartidores pagaron lo que debían: cuentan por el día en que se pagaron.
      prisma.cobroDeuda.findMany({ where: { pagadoEn: { gte: desde, lt: sumarDias(hasta, 2) } }, select: { comisionProcesador: true, pagadoEn: true } }),
      // Los que pagan el negocio o el repartidor se recuperan: no son gasto.
      prisma.reembolso.findMany({ where: { responsable: "PEDIMO", dia: { gte: desde, lte: hasta } }, select: { monto: true } }),
      // Solo de cortes ya generados, por el lunes de su semana.
      prisma.corte.aggregate({ where: { periodoInicio: { gte: desde, lte: hasta } }, _sum: { iva: true, retencionIsr: true, retencionIva: true } }),
    ]);
    const suma = (campo) => aCentavos(impuestos._sum[campo] ?? "0");
    const enPeriodo = (instante) => {
      const dia = diaMexico(instante);
      return dia >= desde && dia <= hasta;
    };

    res.json({
      ok: true,
      desde: fechaISO(desde),
      hasta: fechaISO(hasta),
      // Dinero que Pedimo cobró o retuvo y le toca al SAT: no es utilidad.
      ivaCobradoCentavos: suma("iva"),
      retencionIsrCentavos: suma("retencionIsr"),
      retencionIvaCentavos: suma("retencionIva"),
      ...calcularReporte({
        pedidos: pedidos.map((p) => ({ id: p.id, estado: p.estado, causaCancelacion: p.causaCancelacion, ...montosCobrados(p) })),
        reclamosCentavos: reclamos.filter((r) => enPeriodo(r.creadoEn)).map((r) => aCentavos(r.montoDescontar)),
        bonosCentavos: bonos.map((b) => aCentavos(b.monto)),
        compensacionesCentavos: pedidos.map((p) => aCentavos(p.compensacion)),
        reembolsosCentavos: reembolsos.map((r) => aCentavos(r.monto)),
        // La comisión de Mercado Pago la absorbe Pedimo.
        procesadorCentavos: [
          ...pedidos.filter((p) => p.pago?.estado === "APROBADO" && p.pago.comisionProcesador !== null).map((p) => p.pago.comisionProcesador),
          ...fichas.filter((f) => enPeriodo(f.pagadoEn)).map((f) => f.comisionProcesador),
        ].map(aCentavos),
      }),
    });
  });
}

module.exports = { registrarReportes };
