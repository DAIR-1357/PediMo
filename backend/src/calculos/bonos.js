// Bonos del repartidor: meta de la semana y referidos. Funciones puras.

function validar({ entregas, bonoCentavos }) {
  if (!Number.isSafeInteger(entregas) || entregas <= 0) throw new TypeError(`Las entregas deben ser un entero mayor que 0 (recibido: ${entregas})`);
  if (!Number.isSafeInteger(bonoCentavos) || bonoCentavos < 0) throw new TypeError(`El bono debe ser un entero de centavos no negativo (recibido: ${bonoCentavos})`);
}

/**
 * @param regla { entregas, bonoCentavos }; con bono en 0 está apagada
 * @param llevas pedidos entregados
 * @returns lo que gana, en centavos; 0 si no la completó
 */
function bonoPorEntregas(regla, llevas) {
  validar(regla);
  if (!Number.isSafeInteger(llevas) || llevas < 0) throw new TypeError(`Las entregas hechas deben ser un entero (recibido: ${llevas})`);
  return llevas >= regla.entregas ? regla.bonoCentavos : 0;
}

module.exports = { bonoPorEntregas };
