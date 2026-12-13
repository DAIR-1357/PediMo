// Cuándo hay más pedidos. Funciones puras. Devuelven niveles y no cantidades, para no revelar las ventas de nadie.

const MINIMO_PEDIDOS = 30; // con menos, un solo día raro parecería costumbre
const PEDIDOS_ALTA = 3; // de un negocio en la última hora

/** @param cuantos de esa hora. @param maximo el de la hora con más pedidos de la semana */
function nivelDe(cuantos, maximo) {
  if (cuantos * 3 >= maximo * 2) return "ALTA";
  return cuantos * 3 >= maximo ? "MEDIA" : "BAJA";
}

/**
 * @param momentos [{ dia: 0 domingo a 6 sábado, hora: 0 a 23 }] uno por pedido
 * @returns [{ dia, horas: [{ hora, nivel: "ALTA"|"MEDIA"|"BAJA" }] }] los 7 días, solo horas con pedidos. null si faltan datos
 */
function calcularHoras(momentos) {
  if (momentos.length < MINIMO_PEDIDOS) return null;
  const cuentas = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const { dia, hora } of momentos) {
    if (!(dia in cuentas) || !(hora in cuentas[dia])) throw new RangeError(`Momento inválido: día ${dia}, hora ${hora}`);
    cuentas[dia][hora] += 1;
  }
  const maximo = Math.max(...cuentas.flat());
  return cuentas.map((horas, dia) => ({ dia, horas: horas.flatMap((n, hora) => (n === 0 ? [] : [{ hora, nivel: nivelDe(n, maximo) }])) }));
}

/** Negocio con pedidos en la última hora. */
const nivelNegocio = (pedidos) => (pedidos >= PEDIDOS_ALTA ? "ALTA" : "NORMAL");

module.exports = { calcularHoras, MINIMO_PEDIDOS, nivelNegocio };
