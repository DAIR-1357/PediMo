// Qué abre cada aviso al tocarlo y a cuál reemplaza. La app lee la ruta (frontend/src/avisos.js); las versiones anteriores
// la ignoran y abren Disponibles. Dos avisos con la misma etiqueta: queda solo el último.

/** Aviso de pedido nuevo a los repartidores. Es el que se usa si el aviso no dice otro. */
const DISPONIBLES = Object.freeze({ etiqueta: "pedido-nuevo", ruta: "#/disponibles" });

const pedidoCliente = (id) => ({ etiqueta: `pedido-${id}`, ruta: `#/c/pedido/${id}` });
const pedidoNegocio = (id) => ({ etiqueta: `pedido-${id}`, ruta: `#/restaurante/pedidos/${id}` });
const pedidoRepartidor = (id) => ({ etiqueta: `pedido-${id}`, ruta: `#/pedidos/${id}` });
const TIENDA = Object.freeze({ etiqueta: "tienda", ruta: "#/restaurante/tienda" });
const MENU = Object.freeze({ etiqueta: "menu", ruta: "#/restaurante/menu" });
const FACTURAS = Object.freeze({ etiqueta: "factura", ruta: "#/restaurante/facturas" });
const CUENTA_REPARTIDOR = Object.freeze({ etiqueta: "cuenta", ruta: "#/cierre" });
/** Perfil del repartidor: ahí renueva sus documentos. */
const PERFIL = Object.freeze({ etiqueta: "perfil", ruta: "#/perfil" });
const SOPORTE_CLIENTE = Object.freeze({ etiqueta: "soporte", ruta: "#/c/soporte" });

/** Aparte del aviso del pedido: uno no debe tapar al otro. */
const chatCliente = (id) => ({ etiqueta: `chat-${id}`, ruta: `#/c/pedido/${id}` });
const chatRepartidor = (id) => ({ etiqueta: `chat-${id}`, ruta: `#/pedidos/${id}` });

module.exports = { CUENTA_REPARTIDOR, DISPONIBLES, FACTURAS, MENU, PERFIL, SOPORTE_CLIENTE, TIENDA, chatCliente, chatRepartidor, pedidoCliente, pedidoNegocio, pedidoRepartidor };
