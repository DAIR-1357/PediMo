// Lo que puede hacer el negocio si el mensaje no llega: reenviarlo o corregir el teléfono. Nunca ve la clave.

const { ErrorEntrada } = require("../entrada");
const { ESTADOS_EN_CURSO, generarClaveEntrega, generarTokenCliente } = require("../claveEntrega");
const { encolarMensaje } = require("./cola");

const ESPERA_REENVIO_MS = 60_000;
const MAX_REENVIOS = 5; // cada mensaje cuesta, y al cliente le llegan todos

/** Para consultar junto con el pedido cómo va el último aviso de registro, que es el que se reenvía. */
const INCLUIR_MENSAJE = {
  mensajes: { where: { tipo: "REGISTRO" }, orderBy: { id: "desc" }, take: 1, select: { estado: true } },
};
/** "PENDIENTE" | "ENVIADO" | "ENTREGADO" | "FALLIDO", o null si el pedido no usa mensajes. */
const leerEstadoMensaje = ({ mensajes }) => mensajes[0]?.estado ?? null;

/** Bloquea el pedido propio y revisa que admita otro mensaje. Devuelve el pedido y su último aviso de registro. */
async function bloquearParaReenviar(tx, { pedidoId, restauranteId, activo }) {
  const filas = await tx.$queryRaw`
    SELECT id FROM pedidos WHERE id = ${pedidoId} AND "restauranteId" = ${restauranteId} FOR UPDATE`;
  if (filas.length === 0) throw new ErrorEntrada("Pedido no encontrado", 404);
  const pedido = await tx.pedido.findUnique({
    where: { id: pedidoId },
    select: { id: true, restauranteId: true, repartidorId: true, estado: true, tokenCliente: true, clienteTelefono: true },
  });
  if (!ESTADOS_EN_CURSO.includes(pedido.estado)) throw new ErrorEntrada("El pedido ya terminó", 409);
  if (pedido.tokenCliente === null) throw new ErrorEntrada("Este pedido no usa mensajes: dicta tú la clave al cliente", 409);
  if (!activo) throw new ErrorEntrada("Los mensajes están apagados: pide al administrador que llame al cliente", 409);

  const avisos = await tx.mensajeCliente.findMany({
    where: { pedidoId, tipo: "REGISTRO" },
    orderBy: { id: "desc" },
    select: { estado: true, creadoEn: true },
  });
  if (avisos.length > MAX_REENVIOS) {
    throw new ErrorEntrada("Ya se envió muchas veces: pide al administrador que llame al cliente", 429);
  }
  return { pedido, ultimo: avisos[0] };
}

/** Debe llamarse dentro de prisma.$transaction. */
async function reenviarMensaje(tx, { pedidoId, restauranteId, activo, ahora }) {
  const { ultimo } = await bloquearParaReenviar(tx, { pedidoId, restauranteId, activo });
  if (ultimo?.estado === "PENDIENTE") throw new ErrorEntrada("El mensaje todavía se está enviando", 409);
  if (ultimo && ahora - ultimo.creadoEn < ESPERA_REENVIO_MS) {
    throw new ErrorEntrada("Espera un minuto antes de enviarlo otra vez", 429);
  }
  await encolarMensaje(tx, pedidoId, "REGISTRO", ahora);
}

/**
 * Debe llamarse dentro de prisma.$transaction.
 * El mensaje anterior pudo llegar a otra persona: su clave y su enlace dejan de servir.
 * @returns el pedido como estaba antes
 */
async function corregirTelefono(tx, { pedidoId, restauranteId, activo, ahora, telefono, usuario = `restaurante:${restauranteId}` }) {
  const { pedido } = await bloquearParaReenviar(tx, { pedidoId, restauranteId, activo });
  if (pedido.clienteTelefono === telefono) throw new ErrorEntrada("Ese es el teléfono que ya tiene el pedido");
  await tx.pedido.update({
    where: { id: pedidoId },
    data: { clienteTelefono: telefono, claveEntrega: generarClaveEntrega(), tokenCliente: generarTokenCliente() },
  });
  await tx.mensajeCliente.updateMany({
    where: { pedidoId, estado: "PENDIENTE" },
    data: { estado: "FALLIDO", error: "Se corrigió el teléfono" },
  });
  await encolarMensaje(tx, pedidoId, "REGISTRO", ahora);
  await tx.auditoria.create({
    data: {
      entidad: "Pedido",
      entidadId: String(pedidoId),
      accion: "TELEFONO_CORREGIDO",
      valorAnterior: { clienteTelefono: pedido.clienteTelefono },
      valorNuevo: { clienteTelefono: telefono },
      usuario,
    },
  });
  return pedido;
}

module.exports = { INCLUIR_MENSAJE, MAX_REENVIOS, leerEstadoMensaje, reenviarMensaje, corregirTelefono };
