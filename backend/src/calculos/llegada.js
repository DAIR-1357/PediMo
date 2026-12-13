// "Ya casi llega": distancia entre el repartidor y el punto de entrega. Función pura.

const { distanciaLineaRecta } = require("./distancia");

const METROS_POR_LLEGAR = 300;

/**
 * @param {{latitud:number, longitud:number}|null} repartidor último punto vigente
 * @param {{latitud:number, longitud:number}|null} destino punto que marcó el cliente
 * @returns {{ metros: number|null, porLlegar: boolean|null }} null si falta alguno de los dos puntos
 */
function estadoLlegada(repartidor, destino) {
  if (!repartidor || !destino) return { metros: null, porLlegar: null };
  const metros = distanciaLineaRecta(repartidor, destino);
  return { metros, porLlegar: metros <= METROS_POR_LLEGAR };
}

module.exports = { estadoLlegada, METROS_POR_LLEGAR };
