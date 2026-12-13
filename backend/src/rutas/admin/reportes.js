// Reporte de ventas, comisiones y utilidad de un periodo.

const { ErrorEntrada, fechaISO, leerDia } = require("../../entrada");
const { diaMexico, sumarDias } = require("../../semana");
const { calcularReporte } = require("../../calculos/reporte");
const { aCentavos } = require("../../calculos/dinero");

const MAX_DIAS = 366;

function registrarReportes(router, prisma) {
  // Ambos días incluidos. Los pedidos cuentan por su día; los reclamos, por el día en que se crearon (hora de México).
  router.get("/reportes", async (req, res) => {
    const desde = leerDia(req.query.desde);
    const hasta = leerDia(req.query.hasta);
    if (hasta < desde) throw new ErrorEntrada("hasta no puede ser anterior a desde");
    if (hasta >= sumarDias(desde, MAX_DIAS)) throw new ErrorEntrada(`El periodo máximo es de ${MAX_DIAS} días`);

    const [pedidos, reclamos] = await Promise.all([
      prisma.pedido.findMany({
        where: { dia: { gte: desde, lte: hasta }, OR: [{ estado: "ENTREGADO" }, { causaCancelacion: { not: null } }] },
        select: {
          id: true,
          estado: true,
          montoComida: true,
          comisionRestaurante: true,
          tarifaCliente: true,
          pagoRepartidor: true,
          comisionEnvio: true,
          cuotaServicio: true,
          propina: true,
          cargoPrioridad: true,
          descuentoCupon: true,
          causaCancelacion: true,
          pago: { select: { estado: true, comisionProcesador: true } },
        },
      }),
      // creadoEn es un instante: se trae un margen y se filtra abajo por el día en México.
      prisma.reclamo.findMany({
        where: { estado: "APROBADO", creadoEn: { gte: desde, lt: sumarDias(hasta, 2) } },
        select: { montoDescontar: true, creadoEn: true },
      }),
    ]);
    const enPeriodo = ({ creadoEn }) => {
      const dia = diaMexico(creadoEn);
      return dia >= desde && dia <= hasta;
    };

    res.json({
      ok: true,
      desde: fechaISO(desde),
      hasta: fechaISO(hasta),
      ...calcularReporte({
        pedidos: pedidos.map((p) => ({
          id: p.id,
          estado: p.estado,
          causaCancelacion: p.causaCancelacion,
          montoComidaCentavos: aCentavos(p.montoComida),
          comisionCentavos: aCentavos(p.comisionRestaurante),
          tarifaClienteCentavos: aCentavos(p.tarifaCliente),
          pagoRepartidorCentavos: aCentavos(p.pagoRepartidor),
          comisionEnvioCentavos: aCentavos(p.comisionEnvio),
          cuotaServicioCentavos: aCentavos(p.cuotaServicio),
          propinaCentavos: aCentavos(p.propina),
          cargoPrioridadCentavos: aCentavos(p.cargoPrioridad),
          descuentoCuponCentavos: aCentavos(p.descuentoCupon),
        })),
        reclamosCentavos: reclamos.filter(enPeriodo).map((r) => aCentavos(r.montoDescontar)),
        // La comisión de Mercado Pago la absorbe Pedimo.
        procesadorCentavos: pedidos
          .filter((p) => p.pago?.estado === "APROBADO" && p.pago.comisionProcesador !== null)
          .map((p) => aCentavos(p.pago.comisionProcesador)),
      }),
    });
  });
}

module.exports = { registrarReportes };
