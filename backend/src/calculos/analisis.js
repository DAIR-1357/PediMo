// Resumen de una semana para el negocio. Funciones puras, en centavos enteros.

const MAX_PRODUCTOS = 10;
const MAX_HORAS = 3;

/**
 * @param pedidos { estado: "ENTREGADO"|"RECHAZADO", montoComidaCentavos, hora: 0 a 23 en México, sinRespuesta: boolean,
 *   productos: [{ nombre, cantidad, precioCentavos }] }. Los rechazados solo se cuentan
 * @returns {{ pedidos, ventasCentavos, promedioCentavos: number|null, rechazados, sinRespuesta,
 *   masVendidos: [{nombre, cantidad, importeCentavos}], horas: [{hora, pedidos}] }} promedio: null sin entregados
 */
function analizarSemana(pedidos) {
  const entregados = pedidos.filter((p) => p.estado === "ENTREGADO");
  const rechazados = pedidos.filter((p) => p.estado === "RECHAZADO");
  const ventasCentavos = entregados.reduce((total, p) => total + p.montoComidaCentavos, 0);
  if (!Number.isSafeInteger(ventasCentavos)) throw new TypeError("Los montos deben ser enteros de centavos");

  // Por nombre: si el negocio borró un producto y lo volvió a crear, para él es el mismo.
  const productos = new Map();
  for (const { nombre, cantidad, precioCentavos } of entregados.flatMap((p) => p.productos)) {
    const previo = productos.get(nombre) ?? { nombre, cantidad: 0, importeCentavos: 0 };
    productos.set(nombre, { nombre, cantidad: previo.cantidad + cantidad, importeCentavos: previo.importeCentavos + cantidad * precioCentavos });
  }
  const horas = new Map();
  for (const { hora } of entregados) horas.set(hora, (horas.get(hora) ?? 0) + 1);

  return {
    pedidos: entregados.length,
    ventasCentavos,
    promedioCentavos: entregados.length === 0 ? null : Math.round(ventasCentavos / entregados.length),
    rechazados: rechazados.length,
    sinRespuesta: rechazados.filter((p) => p.sinRespuesta).length,
    masVendidos: [...productos.values()]
      .sort((a, b) => b.cantidad - a.cantidad || b.importeCentavos - a.importeCentavos || a.nombre.localeCompare(b.nombre, "es"))
      .slice(0, MAX_PRODUCTOS),
    horas: [...horas].map(([hora, cuantos]) => ({ hora, pedidos: cuantos })).sort((a, b) => b.pedidos - a.pedidos || a.hora - b.hora).slice(0, MAX_HORAS),
  };
}

module.exports = { analizarSemana };
