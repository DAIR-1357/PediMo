// Última ubicación de cada repartidor desde que toma un pedido hasta que lo entrega. Solo en memoria y sin historial:
// no queda registro de sus recorridos (LFPDPPP). Como tiempoReal.js, sirve con un solo proceso de Node.
// Si el servidor se reinicia, el teléfono la vuelve a mandar en unos segundos.

const VIGENCIA_MS = 2 * 60_000; // Sin un punto nuevo en este tiempo, el cliente deja de verlo
const INTERVALO_MINIMO_MS = 5_000; // Puntos más seguidos se ignoran

function crearUbicaciones({ ahora = () => new Date() } = {}) {
  const puntos = new Map(); // repartidorId → { latitud, longitud, precision, actualizadaEn }
  const avisados = new Map(); // repartidorId → Set de pedidos a cuyo cliente ya se avisó "ya casi llega"

  return {

    /** Devuelve false si llegó antes del intervalo mínimo y no se guardó. */
    guardar(repartidorId, { latitud, longitud, precision = null }) {
      const instante = ahora();
      const previo = puntos.get(repartidorId);
      if (previo && instante - previo.actualizadaEn < INTERVALO_MINIMO_MS) return false;
      puntos.set(repartidorId, { latitud, longitud, precision, actualizadaEn: instante });
      return true;
    },

    /** Último punto vigente o null. */
    leer(repartidorId) {
      const p = puntos.get(repartidorId);
      if (!p) return null;
      if (ahora() - p.actualizadaEn > VIGENCIA_MS) {
        puntos.delete(repartidorId);
        return null;
      }
      return { ...p };
    },

    /** true la primera vez para ese pedido: el aviso "ya casi llega" sale una sola vez. */
    marcarPorLlegar(repartidorId, pedidoId) {
      const propios = avisados.get(repartidorId) ?? new Set();
      if (propios.has(pedidoId)) return false;
      avisados.set(repartidorId, propios.add(pedidoId));
      return true;
    },

    /** Al dejar de llevar pedidos: se olvida su punto y a quién se avisó. */
    borrar(repartidorId) {
      puntos.delete(repartidorId);
      avisados.delete(repartidorId);
    },

    contar: () => puntos.size,
  };
}

module.exports = { crearUbicaciones, VIGENCIA_MS, INTERVALO_MINIMO_MS };
