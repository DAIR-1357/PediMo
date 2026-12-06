// Reclamos: registrar, aprobar y rechazar. El descuento se aplica al generar el corte (cortes.js).

const { ErrorEntrada, ID_MAXIMO, fechaISO, leerId, leerTexto } = require("../../entrada");
const { aCentavos, aPesos } = require("../../calculos/dinero");
const { leerCentavos, auditar, bloquearRestaurante } = require("./comun");

const ESTADOS = ["ABIERTO", "APROBADO", "RECHAZADO"];
const ESTADOS_RECLAMABLES = ["ENTREGADO", "CANCELADO", "DEVUELTO"];

const INCLUIR = {
  pedido: { select: { dia: true, restaurante: { select: { id: true, nombre: true } } } },
  corte: { select: { periodoInicio: true } },
};

function presentarReclamo(r) {
  return {
    id: r.id,
    pedidoId: r.pedidoId,
    diaPedido: fechaISO(r.pedido.dia),
    restaurante: r.pedido.restaurante,
    motivo: r.motivo,
    evidencia: r.evidencia,
    montoDescontarCentavos: aCentavos(r.montoDescontar),
    estado: r.estado,
    semanaCorte: r.corte ? fechaISO(r.corte.periodoInicio) : null, // null: todavía no se descuenta
    creadoEn: r.creadoEn.toISOString(),
  };
}

/** Cambia un reclamo ABIERTO. Si ya tiene ese estado no hace nada; si tiene el otro, 409. */
function resolver(prisma, id, estado, motivo) {
  return prisma.$transaction(async (tx) => {
    const { pedido } =
      (await tx.reclamo.findUnique({ where: { id }, select: { pedido: { select: { restauranteId: true } } } })) ?? {};
    if (!pedido) throw new ErrorEntrada("Reclamo no encontrado", 404);
    // Espera a otra aprobación o a un corte en proceso, y después lee el estado que quedó.
    await bloquearRestaurante(tx, pedido.restauranteId);
    const anterior = await tx.reclamo.findUnique({ where: { id }, include: INCLUIR });
    if (anterior.estado === estado) return { repetido: true, reclamo: presentarReclamo(anterior) };
    if (anterior.estado !== "ABIERTO") throw new ErrorEntrada(`El reclamo ya está ${anterior.estado}`, 409);

    const actual = await tx.reclamo.update({ where: { id }, data: { estado }, include: INCLUIR });
    await auditar(tx, {
      entidad: "Reclamo",
      entidadId: id,
      accion: estado,
      valorAnterior: { estado: anterior.estado },
      valorNuevo: { estado, montoDescontarCentavos: aCentavos(actual.montoDescontar), ...(motivo ? { motivo } : {}) },
    });
    return { repetido: false, reclamo: presentarReclamo(actual) };
  });
}

function registrarReclamos(router, prisma, { ahora }) {
  router.get("/reclamos", async (req, res) => {
    const { estado } = req.query;
    if (estado !== undefined && !ESTADOS.includes(estado)) throw new ErrorEntrada(`estado debe ser ${ESTADOS.join(", ")}`);
    const reclamos = await prisma.reclamo.findMany({ where: { estado }, include: INCLUIR, orderBy: { id: "desc" } });
    res.json({ ok: true, reclamos: reclamos.map(presentarReclamo) });
  });

  router.post("/reclamos", async (req, res) => {
    const c = req.body ?? {};
    if (!Number.isInteger(c.pedidoId) || c.pedidoId <= 0 || c.pedidoId > ID_MAXIMO) {
      throw new ErrorEntrada("pedidoId debe ser un entero positivo");
    }
    const motivo = leerTexto(c.motivo, "el motivo", 300);
    const evidencia = leerTexto(c.evidencia, "la evidencia", 500);
    const monto = leerCentavos(c.montoDescontarCentavos, "montoDescontarCentavos");

    const reclamo = await prisma.$transaction(async (tx) => {
      const pedido = await tx.pedido.findUnique({
        where: { id: c.pedidoId },
        select: { id: true, restauranteId: true, estado: true, montoComida: true, tarifaCliente: true },
      });
      if (!pedido) throw new ErrorEntrada("Pedido no encontrado", 404);
      if (!ESTADOS_RECLAMABLES.includes(pedido.estado)) {
        throw new ErrorEntrada(`No se puede reclamar un pedido en estado ${pedido.estado}`, 409);
      }
      await bloquearRestaurante(tx, pedido.restauranteId);

      const previos = await tx.reclamo.findMany({ where: { pedidoId: pedido.id, estado: { in: ["ABIERTO", "APROBADO"] } } });
      const abierto = previos.find((r) => r.estado === "ABIERTO");
      if (abierto) throw new ErrorEntrada(`El pedido ya tiene abierto el reclamo ${abierto.id}`, 409);
      // Por error del restaurante se descuenta, como máximo, la comida y el envío.
      const aprobado = previos.reduce((total, r) => total + aCentavos(r.montoDescontar), 0);
      const disponible = aCentavos(pedido.montoComida) + aCentavos(pedido.tarifaCliente) - aprobado;
      if (monto > disponible) {
        throw new ErrorEntrada(`El máximo por descontar de este pedido es $${aPesos(Math.max(disponible, 0))}`);
      }

      const creado = presentarReclamo(
        await tx.reclamo.create({
          data: { pedidoId: pedido.id, motivo, evidencia, montoDescontar: aPesos(monto), creadoEn: ahora() },
          include: INCLUIR,
        })
      );
      await auditar(tx, { entidad: "Reclamo", entidadId: creado.id, accion: "ALTA", valorNuevo: creado });
      return creado;
    });
    res.status(201).json({ ok: true, reclamo });
  });

  router.post("/reclamos/:id/aprobar", async (req, res) => {
    const id = leerId(req.params.id, "del reclamo");
    res.json({ ok: true, ...(await resolver(prisma, id, "APROBADO")) });
  });

  router.post("/reclamos/:id/rechazar", async (req, res) => {
    const id = leerId(req.params.id, "del reclamo");
    const motivo = leerTexto(req.body?.motivo, "el motivo del rechazo", 300);
    res.json({ ok: true, ...(await resolver(prisma, id, "RECHAZADO", motivo)) });
  });
}

module.exports = { registrarReclamos };
