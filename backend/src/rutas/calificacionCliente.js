// El cliente califica un pedido entregado: POST /api/cliente/cuenta/pedidos/:id/calificacion. Una sola vez, sin editar.

const { ErrorEntrada, leerId, leerTexto } = require("../entrada");
const { DIAS_PARA_CALIFICAR, limiteCalificar } = require("../calculos/calificacion");

const MAX_COMENTARIO = 300;

function leerEstrellas(valor, nombre) {
  if (!Number.isInteger(valor) || valor < 1 || valor > 5) throw new ErrorEntrada(`Elige de 1 a 5 estrellas para ${nombre}`);
  return valor;
}

function leerComentario(valor) {
  if (valor === undefined || valor === null || (typeof valor === "string" && valor.trim() === "")) return null;
  return leerTexto(valor, "el comentario", MAX_COMENTARIO);
}

function registrarCalificacion(router, prisma, { ahora }) {
  router.post("/pedidos/:id/calificacion", async (req, res) => {
    const id = leerId(req.params.id, "del pedido");
    const c = req.body ?? {};
    const negocio = leerEstrellas(c.negocio, "el negocio");
    const comentario = leerComentario(c.comentario);
    // Las versiones anteriores de la app no lo mandan: ahí decía que solo lo lee Pedimo.
    const comentarioVisible = comentario !== null && c.comentarioVisible === true;
    const pedido = await prisma.pedido.findFirst({ where: { id, clienteId: req.cliente.id } });
    if (!pedido) throw new ErrorEntrada("Pedido no encontrado", 404);
    const entrega = pedido.repartidorId === null ? null : leerEstrellas(c.entrega, "la entrega");
    const limite = limiteCalificar(pedido);
    if (limite === null) throw new ErrorEntrada("Podrás calificar cuando recibas tu pedido", 409);
    const instante = ahora();
    if (instante > limite) throw new ErrorEntrada(`Solo se puede calificar durante los ${DIAS_PARA_CALIFICAR} días después de la entrega`, 409);
    const { restauranteId, repartidorId } = pedido;
    try {
      await prisma.calificacion.create({ data: { pedidoId: id, restauranteId, repartidorId, negocio, entrega, comentario, comentarioVisible, creadaEn: instante } });
    } catch (error) {
      if (error.code === "P2002") throw new ErrorEntrada("Ya calificaste este pedido", 409);
      throw error;
    }
    res.status(201).json({ ok: true, calificacion: { negocio, entrega, comentario } });
  });
}

module.exports = { registrarCalificacion };
