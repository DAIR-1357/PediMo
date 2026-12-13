// Ganancias de una semana, por día y por pedido: GET /api/repartidor/ganancias?semana=AAAA-MM-DD (cualquier día de ella).

const { contarEntregas, leerMeta } = require("../bonos");
const { CAMPOS_BONO, presentarBono } = require("../presentarBono");
const { calcularGanancias } = require("../calculos/ganancias");
const { CAMPOS_COBRO, montosCobrados } = require("../desistir");
const { ErrorEntrada, fechaISO, leerDia } = require("../entrada");
const { lunesDe, lunesDelDia, sumarDias } = require("../semana");

/** Sin datos del cliente: el pedido ya terminó. */
const presentarPedido = (p) => ({
  id: p.id,
  dia: p.dia,
  negocio: p.negocio,
  entregado: p.estado === "ENTREGADO", // false: se canceló y aun así se le paga
  terminadoEn: p.terminadoEn,
  enviosCentavos: p.enviosCentavos,
  propinasCentavos: p.propinasCentavos,
  prioridadCentavos: p.prioridadCentavos,
  totalCentavos: p.totalCentavos,
});

function registrarGanancias(router, prisma, { ahora }) {
  router.get("/ganancias", async (req, res) => {
    const actual = lunesDe(ahora());
    const lunes = req.query.semana === undefined ? actual : lunesDelDia(leerDia(req.query.semana));
    if (lunes > actual) throw new ErrorEntrada("Esa semana todavía no empieza");
    const dias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
    const pedidos = await prisma.pedido.findMany({
      where: { repartidorId: req.repartidor.id, dia: { gte: lunes, lte: dias[6] }, OR: [{ estado: "ENTREGADO" }, { causaCancelacion: { not: null } }] },
      select: { ...CAMPOS_COBRO, id: true, dia: true, estado: true, entregadoEn: true, restaurante: { select: { nombre: true } } },
      orderBy: [{ dia: "desc" }, { id: "desc" }],
    });
    const repartidorId = req.repartidor.id;
    const bonos = (await prisma.bonoRepartidor.findMany({ where: { repartidorId, dia: { gte: lunes, lte: dias[6] } }, select: CAMPOS_BONO, orderBy: { id: "asc" } })).map(presentarBono);
    const meta = await leerMeta(prisma, lunes);
    const semana = calcularGanancias(
      pedidos.map((p) => ({
        ...montosCobrados(p),
        id: p.id,
        dia: fechaISO(p.dia),
        estado: p.estado,
        causaCancelacion: p.causaCancelacion,
        negocio: p.restaurante.nombre,
        terminadoEn: p.entregadoEn?.toISOString() ?? null,
      })),
      dias.map(fechaISO),
      bonos.map((b) => b.montoCentavos)
    );
    res.json({ ok: true, desde: fechaISO(lunes), hasta: fechaISO(dias[6]), actual: lunes.getTime() === actual.getTime(), ...semana, pedidos: semana.pedidos.map(presentarPedido), bonos,
      meta: meta && { ...meta, llevas: await contarEntregas(prisma, repartidorId, lunes, dias[6]) },
    });
  });
}

module.exports = { registrarGanancias };
