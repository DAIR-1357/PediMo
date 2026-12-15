// Clientes de la app que no pueden pedir porque un repartidor marcó que no pagaron, o que no salieron a recibir un pedido en efectivo. El administrador los desbloquea.

const { ErrorEntrada, fechaISO, leerId, leerTelefono, leerTexto } = require("../../entrada");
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

const CAMPOS = {
  id: true,
  nombre: true,
  telefono: true,
  bloqueadoPorImpago: true,
  motivoBloqueo: true,
  pedidos: {
    where: SIN_PAGAR,
    orderBy: { id: "desc" },
    take: MAX_IMPAGOS,
    include: { restaurante: { select: { nombre: true } }, repartidor: { select: { nombre: true } } },
  },
};
const presentarCliente = ({ pedidos, ...c }) => ({ ...c, impagos: pedidos.map(presentarImpago) });

function registrarClientes(router, prisma) {
  // Uno solo, por su teléfono completo: no hay lista de clientes que hojear.
  router.get("/clientes", async (req, res) => {
    const telefono = leerTelefono(req.query.telefono);
    const cliente = await prisma.cliente.findFirst({ where: { telefono }, select: { ...CAMPOS, _count: { select: { pedidos: true } } } });
    if (!cliente) throw new ErrorEntrada("Nadie pide en la app con ese teléfono", 404);
    const { _count, ...datos } = cliente;
    res.json({ ok: true, cliente: { ...presentarCliente(datos), cantidadPedidos: _count.pedidos } });
  });

  // Puede entrar y ver sus pedidos, y los que ya hizo siguen. Solo no puede pedir otro.
  router.post("/clientes/:id/bloquear", async (req, res) => {
    const id = leerId(req.params.id, "del cliente");
    const motivo = leerTexto(req.body?.motivo, "el motivo", 300);
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.cliente.updateMany({ where: { id, motivoBloqueo: null }, data: { motivoBloqueo: motivo } });
      if (count === 0) {
        const existe = await tx.cliente.findUnique({ where: { id }, select: { id: true } });
        throw existe ? new ErrorEntrada("Este cliente ya estaba bloqueado", 409) : new ErrorEntrada("Cliente no encontrado", 404);
      }
      await auditar(tx, { entidad: "Cliente", entidadId: id, accion: "BLOQUEO_MANUAL", valorNuevo: { motivo } });
    });
    res.json({ ok: true });
  });

  router.get("/clientes/bloqueados", async (req, res) => {
    const clientes = await prisma.cliente.findMany({
      where: { OR: [{ bloqueadoPorImpago: true }, { motivoBloqueo: { not: null } }] },
      select: CAMPOS,
      orderBy: { id: "asc" },
    });
    res.json({ ok: true, clientes: clientes.map(presentarCliente) });
  });

  // Quita los dos bloqueos. El pedido conserva su marca de impago: aquí solo se le permite volver a pedir.
  router.post("/clientes/:id/desbloquear", async (req, res) => {
    const id = leerId(req.params.id, "del cliente");
    const motivo = leerTexto(req.body?.motivo, "el motivo", 300);
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM clientes WHERE id = ${id} FOR UPDATE`;
      const anterior = await tx.cliente.findUnique({ where: { id }, select: { bloqueadoPorImpago: true, motivoBloqueo: true } });
      if (!anterior || (!anterior.bloqueadoPorImpago && anterior.motivoBloqueo === null)) {
        throw anterior ? new ErrorEntrada("Este cliente no está bloqueado", 409) : new ErrorEntrada("Cliente no encontrado", 404);
      }
      await tx.cliente.update({ where: { id }, data: { bloqueadoPorImpago: false, motivoBloqueo: null } });
      await auditar(tx, {
        entidad: "Cliente",
        entidadId: id,
        accion: anterior.bloqueadoPorImpago ? "DESBLOQUEO_IMPAGO" : "DESBLOQUEO",
        valorAnterior: { bloqueadoPorImpago: anterior.bloqueadoPorImpago, ...(anterior.motivoBloqueo !== null && { motivoBloqueo: anterior.motivoBloqueo }) },
        valorNuevo: { bloqueadoPorImpago: false, motivo },
      });
    });
    res.json({ ok: true });
  });
}

module.exports = { registrarClientes };
