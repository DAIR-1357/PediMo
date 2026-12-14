// Lo que un repartidor le debe a Pedimo y el límite vigente. La regla está en calculos/deuda.js.

const { aCentavos } = require("./calculos/dinero");
const { filtroVigencia } = require("./configuracion");
const { leerCuenta } = require("./cuentaRepartidor");

/**
 * El suyo, si el administrador le puso uno; si no, el general.
 * Sin parámetros vigentes no hay límite: un repartidor no se queda sin trabajar por una configuración que falta.
 */
async function leerTopeDeuda(cliente, repartidorId, instante) {
  const repartidor = await cliente.repartidor.findUnique({ where: { id: repartidorId }, select: { topeDeuda: true } });
  if (repartidor !== null && repartidor.topeDeuda !== null) return aCentavos(repartidor.topeDeuda);
  const vigentes = await cliente.parametros.findFirst({ where: filtroVigencia(instante), orderBy: { vigenteDesde: "desc" }, select: { topeDeudaRepartidor: true } });
  return vigentes === null ? 0 : aCentavos(vigentes.topeDeudaRepartidor);
}

/** @param cliente prisma o una transacción. @returns { pendienteCentavos, topeCentavos } como lo espera calculos/deuda.js */
async function leerDeuda(cliente, repartidorId, instante) {
  const topeCentavos = await leerTopeDeuda(cliente, repartidorId, instante);
  const { pendienteCentavos } = (await leerCuenta(cliente, repartidorId, instante)).cuenta;
  return { pendienteCentavos, topeCentavos };
}

module.exports = { leerDeuda, leerTopeDeuda };
