// Ventas y corte semanal del restaurante. Funciones puras, en centavos enteros.
// La comisión se cobra solo por pedidos ENTREGADO, con el monto guardado al registrar cada pedido.

const GRUPO_POR_ESTADO = Object.freeze({
  ENTREGADO: "entregados",
  PENDIENTE: "enCurso",
  ASIGNADO: "enCurso",
  RECOGIDO: "enCurso",
  CANCELADO: "cancelados",
  DEVUELTO: "cancelados",
});

function validarCentavos(valor, nombre) {
  if (!Number.isSafeInteger(valor) || valor < 0) {
    throw new TypeError(`${nombre} debe ser un entero de centavos no negativo (recibido: ${valor})`);
  }
}

function sumar(a, b) {
  const suma = a + b;
  if (!Number.isSafeInteger(suma)) throw new RangeError("Total fuera de rango");
  return suma;
}

/**
 * Agrupa los pedidos. Solo `entregados` lleva comisión.
 * @param {Array<{id?:number, estado:string, montoComidaCentavos:number, comisionCentavos:number}>} pedidos
 */
function resumirPedidos(pedidos) {
  if (!Array.isArray(pedidos)) throw new TypeError("pedidos debe ser una lista");
  const resumen = {
    entregados: { pedidos: 0, montoComidaCentavos: 0, comisionCentavos: 0 },
    enCurso: { pedidos: 0, montoComidaCentavos: 0 },
    cancelados: { pedidos: 0, montoComidaCentavos: 0 },
  };
  for (const p of pedidos) {
    if (!Object.hasOwn(GRUPO_POR_ESTADO, p.estado)) throw new TypeError(`Pedido ${p.id}: estado desconocido: ${p.estado}`);
    validarCentavos(p.montoComidaCentavos, `Pedido ${p.id}: montoComidaCentavos`);
    validarCentavos(p.comisionCentavos, `Pedido ${p.id}: comisionCentavos`);
    const grupo = resumen[GRUPO_POR_ESTADO[p.estado]];
    grupo.pedidos += 1;
    grupo.montoComidaCentavos = sumar(grupo.montoComidaCentavos, p.montoComidaCentavos);
    if (grupo === resumen.entregados) grupo.comisionCentavos = sumar(grupo.comisionCentavos, p.comisionCentavos);
  }
  return resumen;
}

/** El pago nunca es negativo: si los descuentos superan la comisión, la diferencia es saldo a favor. */
function aplicarDescuentos(comisionCentavos, descuentosCentavos) {
  validarCentavos(comisionCentavos, "La comisión");
  validarCentavos(descuentosCentavos, "Los descuentos");
  return {
    comisionCentavos,
    descuentosCentavos,
    aPagarCentavos: Math.max(comisionCentavos - descuentosCentavos, 0),
    saldoAFavorCentavos: Math.max(descuentosCentavos - comisionCentavos, 0),
  };
}

/** @param {{pedidos:Array, descuentosCentavos?:number[]}} datos descuentos: un monto por reclamo aprobado */
function calcularCorte({ pedidos, descuentosCentavos = [] }) {
  const resumen = resumirPedidos(pedidos);
  const descuentos = descuentosCentavos.reduce((total, d) => {
    validarCentavos(d, "Cada descuento");
    return sumar(total, d);
  }, 0);
  return { ...resumen, ...aplicarDescuentos(resumen.entregados.comisionCentavos, descuentos) };
}

module.exports = { resumirPedidos, aplicarDescuentos, calcularCorte };
