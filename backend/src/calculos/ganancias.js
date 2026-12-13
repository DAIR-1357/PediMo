// Lo que ganó un repartidor en una semana. Función pura, en centavos enteros. Es la misma ganancia que suma su cuenta
// (calculos/reporte.js): los pedidos entregados y los cancelados que de todos modos cobra.

const { repartidorCobra } = require("./cancelacion");

const CAMPOS = ["pagoRepartidorCentavos", "propinaCentavos", "cargoPrioridadCentavos"];
/** Los bonos son de la semana, no de un día: solo salen en el total. */
const VACIO = Object.freeze({ pedidos: 0, enviosCentavos: 0, propinasCentavos: 0, prioridadCentavos: 0, totalCentavos: 0 });

/** @param p con los montos ya ajustados por montosCobrados() (src/desistir.js) */
function gananciaDe(p) {
  for (const campo of CAMPOS) {
    if (!Number.isSafeInteger(p[campo]) || p[campo] < 0) throw new TypeError(`Pedido ${p.id}: ${campo} debe ser un entero de centavos no negativo`);
  }
  const [envio, propina, prioridad] = CAMPOS.map((campo) => p[campo]);
  return { enviosCentavos: envio, propinasCentavos: propina, prioridadCentavos: prioridad, totalCentavos: envio + propina + prioridad };
}

const sumar = (a, b) => Object.fromEntries(Object.keys(VACIO).map((campo) => [campo, a[campo] + (b[campo] ?? 0)]));

/**
 * @param pedidos [{ id, dia: "AAAA-MM-DD", estado, causaCancelacion, pagoRepartidorCentavos, propinaCentavos, cargoPrioridadCentavos }]
 * @param dias los de la semana, en orden. Uno sin pedidos sale en ceros
 * @param bonosCentavos los de la semana
 * @returns {{ total: object, dias: object[], pedidos: object[] }} total y cada día: { pedidos, enviosCentavos, propinasCentavos, prioridadCentavos, totalCentavos }. total, además, bonosCentavos
 */
function calcularGanancias(pedidos, dias, bonosCentavos = []) {
  const cobrados = pedidos.filter(repartidorCobra).map((p) => ({ ...p, ...gananciaDe(p) }));
  const ajeno = cobrados.find((p) => !dias.includes(p.dia));
  if (ajeno) throw new RangeError(`Pedido ${ajeno.id}: su día no es de esta semana`);
  const sumarTodos = (lista) => lista.reduce((total, p) => sumar(total, { ...p, pedidos: 1 }), VACIO);
  const bonos = bonosCentavos.reduce((total, b) => {
    if (!Number.isSafeInteger(b) || b < 0) throw new TypeError("Cada bono debe ser un entero de centavos no negativo");
    return total + b;
  }, 0);
  const total = sumarTodos(cobrados);
  return {
    total: { ...total, bonosCentavos: bonos, totalCentavos: total.totalCentavos + bonos },
    dias: dias.map((dia) => ({ dia, ...sumarTodos(cobrados.filter((p) => p.dia === dia)) })),
    pedidos: cobrados,
  };
}

module.exports = { calcularGanancias };
