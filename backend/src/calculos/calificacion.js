// Reglas de las calificaciones de los clientes. Funciones puras; aquí no hay dinero.

const DIA_MS = 24 * 60 * 60 * 1000;
const DIAS_PARA_CALIFICAR = 7;
const MINIMO_PUBLICO = 5; // con menos, una sola opinión pesaría demasiado

/** Hasta cuándo se puede calificar un pedido. null: no está entregado. Los anteriores a entregadoEn cuentan desde que se pidieron. */
function limiteCalificar({ estado, entregadoEn, creadoEn }) {
  return estado === "ENTREGADO" ? new Date((entregadoEn ?? creadoEn).getTime() + DIAS_PARA_CALIFICAR * DIA_MS) : null;
}

/** @param promedio sin redondear, o null si no hay. @returns { promedio, cantidad } con un decimal, o null */
function resumir(promedio, cantidad) {
  return cantidad === 0 || promedio === null ? null : { promedio: Math.round(promedio * 10) / 10, cantidad };
}

/** Lo que ve cualquiera en el catálogo. */
const resumenPublico = (resumen) => (resumen !== null && resumen.cantidad >= MINIMO_PUBLICO ? resumen : null);

module.exports = { DIAS_PARA_CALIFICAR, MINIMO_PUBLICO, limiteCalificar, resumir, resumenPublico };
