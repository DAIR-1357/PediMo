// Clientes de la app que no pueden pedir porque un repartidor marcó que no pagaron, o que no salieron a recibir un pedido en efectivo. El administrador los desbloquea.

const { ErrorEntrada, fechaISO, leerId, leerTexto } = require("../../entrada");
const { montosPedido } = require("../../calculos/montosPedido");
const { auditar } = require("./comun");

const MAX_IMPAGOS = 5;

const SIN_PAGAR = { OR: [{ impago: true }, { ausente: true, metodoPago: "EFECTIVO" }] };

const presentarImpago = (p) => ({
  pedidoId: p.id,
  dia: fechaISO(p.dia),
  totalCentavos: montosPedido(p).totalCobrarCentavos,
  motivo: p.motivoCancelacion,
  ausente: p.ausente,
  restaurante: p.restaurante.nombre,
  repartidor: p.repartidor.nombre,
});

function registrarClientes(router, prisma) {
  router.get("/clientes/bloqueados", async (req, res) => {
    const clientes = await prisma.cliente.findMany({
      where: { bloqueadoPorImpago: true },
      select: {
        id: true,
        nombre: true,
        telefono: true,
        pedidos: {
          where: SIN_PAGAR,
          orderBy: { id: "desc" },
          take: MAX_IMPAGOS,
          include: { restaurante: { select: { nombre: true } }, repartidor: { select: { nombre: true } } },
        },
      },
      orderBy: { id: "asc" },
    });
    res.json({ ok: true, clientes: clientes.map(({ pedidos, ...c }) => ({ ...c, impagos: pedidos.map(presentarImpago) })) });
  });

  // El pedido conserva su marca de impago: aquí solo se le permite volver a pedir.
  router.post("/clientes/:id/desbloquear", async (req, res) => {
    const id = leerId(req.params.id, "del cliente");
    const motivo = leerTexto(req.body?.motivo, "el motivo", 300);
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.cliente.updateMany({ where: { id, bloqueadoPorImpago: true }, data: { bloqueadoPorImpago: false } });
      if (count === 0) {
        const existe = await tx.cliente.findUnique({ where: { id }, select: { id: true } });
        throw existe ? new ErrorEntrada("Este cliente no está bloqueado", 409) : new ErrorEntrada("Cliente no encontrado", 404);
      }
      await auditar(tx, {
        entidad: "Cliente",
        entidadId: id,
        accion: "DESBLOQUEO_IMPAGO",
        valorAnterior: { bloqueadoPorImpago: true },
        valorNuevo: { bloqueadoPorImpago: false, motivo },
      });
    });
    res.json({ ok: true });
  });
}

module.exports = { registrarClientes };
