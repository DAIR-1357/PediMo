// Límite de lo que un repartidor puede deberle a Pedimo. Funciones puras, en centavos enteros.

const AVISO_PORCENTAJE = 80;

function validar(valor, nombre, minimo = -Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(valor) || valor < minimo) throw new TypeError(`${nombre} debe ser un entero de centavos (recibido: ${valor})`);
}

/**
 * En un pedido en efectivo el repartidor cobra la parte de Pedimo y su deuda crece. Con tarjeta baja: esos siempre los puede tomar.
 * @param pendienteCentavos lo que debe; negativo si Pedimo le debe
 * @param topeCentavos en 0 no hay límite
 * @returns {{ bloqueado: boolean, cerca: boolean }} cerca: debe 80% o más, sin llegar al tope
 */
function revisarDeuda({ pendienteCentavos, topeCentavos }) {
  validar(pendienteCentavos, "pendienteCentavos");
  validar(topeCentavos, "topeCentavos", 0);
  if (topeCentavos === 0) return { bloqueado: false, cerca: false };
  const bloqueado = pendienteCentavos >= topeCentavos;
  return { bloqueado, cerca: !bloqueado && pendienteCentavos * 100 >= topeCentavos * AVISO_PORCENTAJE };
}

const puedeTomarPorDeuda = ({ metodoPago }, deuda) => metodoPago === "TARJETA" || !revisarDeuda(deuda).bloqueado;

module.exports = { puedeTomarPorDeuda, revisarDeuda };
