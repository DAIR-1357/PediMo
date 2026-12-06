// Tarifa mínima que se puede guardar. Función pura, en centavos.

const { pagoRepartidor } = require("./calculos/comisiones");

const MAX_PESOS = 999_999;

/**
 * Menor tarifa en pesos enteros con la que el repartidor alcanza el pago mínimo sin que la plataforma
 * ceda parte de su comisión. Con 10% y $15 son $17.
 * @param {{comisionEnvioPb:number, pagoMinimoCentavos:number}} opciones
 * @returns {number|null} null si ninguna tarifa alcanza (por ejemplo, comisión de 100%)
 */
function tarifaMinimaCentavos({ comisionEnvioPb, pagoMinimoCentavos }) {
  const alcanza = (pesos) =>
    pagoRepartidor(pesos * 100, { comisionEnvioPb, pagoMinimoCentavos: 0 }) >= pagoMinimoCentavos;
  if (!alcanza(MAX_PESOS)) return null;
  // Lo que recibe el repartidor nunca baja al subir la tarifa: búsqueda binaria.
  let menor = 1;
  let mayor = MAX_PESOS;
  while (menor < mayor) {
    const medio = Math.floor((menor + mayor) / 2);
    if (alcanza(medio)) mayor = medio;
    else menor = medio + 1;
  }
  return menor * 100;
}

module.exports = { tarifaMinimaCentavos };
