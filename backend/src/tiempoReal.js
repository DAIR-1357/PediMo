// Avisos a las pantallas abiertas cuando cambia un pedido (Server-Sent Events).
// El aviso no lleva datos: la pantalla repite su consulta, y ahí se aplican los permisos de siempre.
// Las conexiones viven en memoria: solo sirve con un proceso de Node.

const LATIDO_MS = 25_000; // el teléfono reconecta si pasa 60 s sin recibir nada
const DURACION_MS = 15 * 60_000; // al reconectar se vuelve a revisar la sesión

function crearTiempoReal({ latidoMs = LATIDO_MS, duracionMs = DURACION_MS } = {}) {
  const conexiones = new Set();

  function enviar(aviso, canales) {
    for (const { res, canales: propios } of conexiones) {
      if (canales.some((c) => propios.includes(c))) res.write(`data: ${aviso}\n\n`);
    }
  }

  return {
    /** Deja la respuesta abierta. Llamar después de revisar el permiso. */
    conectar(res, canales) {
      const conexion = { res, canales };
      res.set({
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no", // que nginx no retenga los avisos
      });
      conexiones.add(conexion);
      res.write(":\n\n");
      const latido = setInterval(() => res.write(":\n\n"), latidoMs);
      const limite = setTimeout(() => res.end(), duracionMs);
      res.on("close", () => {
        conexiones.delete(conexion);
        clearInterval(latido);
        clearTimeout(limite);
      });
    },

    /**
     * Llamar después de confirmar la transacción: antes, la pantalla leería el estado anterior.
     * @param disponibles true si el pedido entra o sale de la lista que ven los repartidores
     */
    avisarPedido({ id, restauranteId, repartidorId, clienteId }, { disponibles = false } = {}) {
      const canales = ["admin", `pedido:${id}`, `restaurante:${restauranteId}`, `repartidor:${repartidorId}`];
      if (clienteId) canales.push(`cliente:${clienteId}`);
      enviar("pedidos", canales);
      if (disponibles) enviar("disponibles", ["disponibles"]);
    },

    /**
     * El repartidor mandó un punto nuevo.
     * @param pedidoIds los que lleva: lo oyen las pantallas de esos clientes
     * @param restauranteIds negocios a los que va a recoger. Es otro aviso, para que sus listas no se vuelvan a consultar
     */
    avisarUbicacion(pedidoIds, restauranteIds = []) {
      if (pedidoIds.length > 0) enviar("ubicacion", pedidoIds.map((id) => `pedido:${id}`));
      if (restauranteIds.length > 0) enviar("repartidor", restauranteIds.map((id) => `restaurante:${id}`));
    },

    /** Mensaje nuevo o leído en el chat del pedido. Solo a las pantallas del cliente y de su repartidor. */
    avisarChat({ id, repartidorId }) {
      enviar("chat", [`pedido:${id}`, `repartidor:${repartidorId}`]);
    },

    /** Un repartidor tocó su botón de emergencia. Solo al administrador. */
    avisarEmergencia() {
      enviar("emergencia", ["admin"]);
    },

    contarConexiones: () => conexiones.size,
  };
}

module.exports = { crearTiempoReal };
