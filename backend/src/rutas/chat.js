// Chat del pedido, dentro de las rutas del cliente y del repartidor: GET y POST /pedidos/:id/chat, y POST /pedidos/:id/chat/leido.
// Solo pedidos de la app, desde que un repartidor lo toma hasta que termina. Cada quien ve lo que habló con la otra persona:
// si otro repartidor toma el pedido, empieza un chat vacío.

const { chatCliente, chatRepartidor } = require("../avisos/destinos");
const { MAX_MENSAJES, MAX_TEXTO, presentarMensaje, traeClave } = require("../chat");
const { ErrorEntrada, ID_MAXIMO, leerId, leerTexto } = require("../entrada");
const { ESTADOS_ACTIVOS } = require("../limites");

/** Pedido propio con el chat abierto. Uno ajeno responde igual que uno que no existe. */
async function buscarPedido(db, id, dueno) {
  const pedido = await db.pedido.findFirst({
    where: { id, origen: "APP", ...dueno },
    select: { id: true, estado: true, repartidorId: true, clienteId: true, claveEntrega: true },
  });
  if (!pedido) throw new ErrorEntrada("Pedido no encontrado", 404);
  if (pedido.repartidorId === null || !ESTADOS_ACTIVOS.includes(pedido.estado)) {
    throw new ErrorEntrada("El chat solo está abierto mientras un repartidor lleva el pedido", 409);
  }
  return pedido;
}

/**
 * @param autor "CLIENTE" | "REPARTIDOR"
 * @param leerDueno de la petición ya identificada a { clienteId } o { repartidorId }
 */
function registrarChat(router, prisma, { ahora, tiempoReal, enviarAviso = null, avisarCuenta, autor, leerDueno }) {
  const otro = autor === "CLIENTE" ? "REPARTIDOR" : "CLIENTE";

  /** Sin el texto: sale en la pantalla bloqueada. */
  function avisarMensaje({ id, clienteId, repartidorId }) {
    const [dueno, destino, quien] =
      otro === "CLIENTE" ? [{ clienteId }, chatCliente(id), "tu repartidor"] : [{ repartidorId }, chatRepartidor(id), "el cliente"];
    avisarCuenta(prisma, enviarAviso, dueno, { titulo: "Tienes un mensaje", texto: `Te escribió ${quien} del pedido ${id}`, ...destino }, { ahora: ahora() });
  }

  router.get("/pedidos/:id/chat", async (req, res) => {
    const { id, repartidorId } = await buscarPedido(prisma, leerId(req.params.id, "del pedido"), leerDueno(req));
    const mensajes = await prisma.mensajeChat.findMany({ where: { pedidoId: id, repartidorId }, orderBy: { id: "asc" } });
    res.set("Cache-Control", "no-store").json({ ok: true, mensajes: mensajes.map(presentarMensaje) });
  });

  router.post("/pedidos/:id/chat", async (req, res) => {
    const pedidoId = leerId(req.params.id, "del pedido");
    const idRegistro = leerTexto(req.body?.idRegistro, "idRegistro", 100);
    const texto = leerTexto(req.body?.texto, "tu mensaje", MAX_TEXTO);
    const { repetido, mensaje, pedido } = await prisma.$transaction(async (tx) => {
      // Misma fila que bloquea la sincronización: el mensaje queda con quien lleva el pedido en ese momento.
      await tx.$queryRaw`SELECT id FROM pedidos WHERE id = ${pedidoId} FOR UPDATE`;
      const propio = await buscarPedido(tx, pedidoId, leerDueno(req));
      const { repartidorId } = propio;
      const previo = await tx.mensajeChat.findUnique({ where: { idRegistro } });
      if (previo) {
        const esElMismo = previo.pedidoId === pedidoId && previo.autor === autor && previo.repartidorId === repartidorId;
        if (!esElMismo) throw new ErrorEntrada("Tu mensaje no se envió. Inténtalo otra vez", 409);
        return { repetido: true, mensaje: previo, pedido: propio };
      }
      if (autor === "CLIENTE" && traeClave(texto, propio.claveEntrega)) {
        throw new ErrorEntrada("No escribas aquí tu clave de entrega. Dásela al repartidor cuando tengas tu pedido en las manos");
      }
      if ((await tx.mensajeChat.count({ where: { pedidoId } })) >= MAX_MENSAJES) {
        throw new ErrorEntrada("Este chat ya llegó a su máximo de mensajes", 429);
      }
      const creado = await tx.mensajeChat.create({ data: { idRegistro, pedidoId, repartidorId, autor, texto, creadoEn: ahora() } });
      return { repetido: false, mensaje: creado, pedido: propio };
    });
    res.status(repetido ? 200 : 201).json({ ok: true, repetido, mensaje: presentarMensaje(mensaje) });
    if (repetido) return;
    tiempoReal.avisarChat(pedido);
    avisarMensaje(pedido);
  });

  // hasta: el último que vio. Uno que llegue mientras tanto sigue sin leer.
  router.post("/pedidos/:id/chat/leido", async (req, res) => {
    const hasta = req.body?.hasta;
    if (!Number.isInteger(hasta) || hasta <= 0 || hasta > ID_MAXIMO) throw new ErrorEntrada("hasta debe ser el id de un mensaje");
    const pedido = await buscarPedido(prisma, leerId(req.params.id, "del pedido"), leerDueno(req));
    const { count } = await prisma.mensajeChat.updateMany({
      where: { pedidoId: pedido.id, repartidorId: pedido.repartidorId, autor: otro, leidoEn: null, id: { lte: hasta } },
      data: { leidoEn: ahora() },
    });
    res.json({ ok: true });
    if (count > 0) tiempoReal.avisarChat(pedido);
  });
}

module.exports = { registrarChat };
