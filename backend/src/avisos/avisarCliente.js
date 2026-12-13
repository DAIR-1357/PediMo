// Avisos push al cliente de la app mientras su pedido avanza. Los pedidos que registra el negocio no tienen cliente
// con cuenta: a ese cliente le llega el WhatsApp con su clave (src/mensajes/), no estos avisos.

const { avisarCuenta: avisarCuentaReal } = require("./avisarCuenta");
const { pedidoCliente } = require("./destinos");

// Salen en la pantalla bloqueada: sin datos personales ni montos.
const TEXTOS = Object.freeze({
  SIN_REPARTIDOR: "Seguimos buscando repartidor. Abre la app para ver cómo va",
  SOLTADO: "El repartidor no pudo ir. Ya buscamos otro",
  ASIGNADO: "Un repartidor va por tu pedido",
  RECOGIDO: "Tu pedido va en camino",
  LISTO: "Tu pedido está listo. Pasa por él y di tu clave de entrega",
  POR_LLEGAR: "Tu pedido ya casi llega. Ten lista tu clave de entrega",
  ESPERANDO: "El repartidor está afuera y no te encuentra. Sal por tu pedido: si no sales pronto, se cancela",
  ENTREGADO: "Tu pedido fue entregado. ¡Gracias por pedir con Pedimo!",
  CANCELADO: "Tu pedido se canceló. Abre la app para ver el motivo",
});

/**
 * Nunca lanza, como avisarCuenta. No hace nada si el pedido no es de la app o el momento no tiene aviso.
 * @param momento un estado de TEXTOS, "SIN_REPARTIDOR", "SOLTADO", "LISTO", "POR_LLEGAR" o "ESPERANDO"
 */
async function avisarCliente(prisma, enviar, pedido, momento, { ahora, avisarCuenta = avisarCuentaReal, registrarError = console.error } = {}) {
  const texto = TEXTOS[momento];
  if (!enviar || !texto || !pedido.clienteId) return;
  try {
    const nombre = pedido.restaurante?.nombre ?? (await prisma.restaurante.findUnique({ where: { id: pedido.restauranteId }, select: { nombre: true } }))?.nombre;
    await avisarCuenta(prisma, enviar, { clienteId: pedido.clienteId }, { titulo: `Tu pedido de ${nombre ?? "Pedimo"}`, texto, ...pedidoCliente(pedido.id) }, { ahora, registrarError });
  } catch (error) {
    registrarError(`Aviso al cliente: ${error.name}`);
  }
}

module.exports = { avisarCliente, TEXTOS_CLIENTE: TEXTOS };
