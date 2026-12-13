// Chat entre el cliente de la app y el repartidor que lleva su pedido. Lo usan sus rutas (rutas/chat.js), la del
// administrador (rutas/admin/chat.js) y la lista de pedidos del repartidor.

const MAX_TEXTO = 500;
const MAX_MENSAJES = 200; // por pedido, entre los dos

const presentarMensaje = (m) => ({
  id: m.id,
  autor: m.autor,
  texto: m.texto,
  creadoEn: m.creadoEn.toISOString(),
  leido: m.leidoEn !== null,
});

/** La clave son 4 dígitos. Escrita en el chat, el repartidor podría marcar la entrega antes de llegar. */
const traeClave = (texto, clave) => texto.split(/\D+/).includes(clave);

/** Para incluir en la consulta de pedidos de un repartidor: los mensajes del cliente que no ha leído. */
const contarSinLeer = (repartidorId) => ({ _count: { select: { chat: { where: { repartidorId, autor: "CLIENTE", leidoEn: null } } } } });

module.exports = { MAX_MENSAJES, MAX_TEXTO, contarSinLeer, presentarMensaje, traeClave };
