// Cuándo puede pagar en efectivo un cliente de la app. Las reglas están en calculos/capital.js.

const { razonSinEfectivo } = require("./calculos/capital");
const { aCentavos, aPesos } = require("./calculos/dinero");

const EN_CURSO = ["POR_CONFIRMAR", "PENDIENTE", "ASIGNADO", "RECOGIDO"];

/** Para leer: $300 y $125.50. */
const pesos = (centavos) => `$${aPesos(centavos).replace(/\.00$/, "")}`;

function textoSinEfectivo(razon, { pedidosParaConfianza, topeEfectivoNuevoCentavos }) {
  if (razon === "CAPITAL") return "Este pedido es muy grande para pagarlo en efectivo";
  const hasta = `Hasta recibir tus primeros ${pedidosParaConfianza} pedidos`;
  if (razon === "EN_CURSO") return `${hasta}, puedes tener uno en efectivo a la vez. Espera a que llegue el que ya pediste`;
  return `${hasta}, puedes pagar en efectivo hasta ${pesos(topeEfectivoNuevoCentavos)} en productos`;
}

/**
 * @param cliente prisma o una transacción
 * @param parametros lo que devuelve cargarParametros()
 * @returns el motivo para mostrarle al cliente, o null si puede pagar en efectivo
 */
async function motivoSinEfectivo(cliente, { clienteId, montoComidaCentavos, parametros }) {
  const entregados = await cliente.pedido.count({ where: { clienteId, estado: "ENTREGADO" } });
  const efectivoEnCurso = await cliente.pedido.count({ where: { clienteId, metodoPago: "EFECTIVO", estado: { in: EN_CURSO } } });
  const { _max } = await cliente.repartidor.aggregate({ where: { estado: "ACTIVO" }, _max: { capitalMaximo: true } });
  const reglas = {
    pedidosParaConfianza: parametros.pedidosParaConfianza,
    topeEfectivoNuevoCentavos: aCentavos(parametros.topeEfectivoNuevo),
  };
  const razon = razonSinEfectivo({
    ...reglas,
    montoComidaCentavos,
    entregados,
    efectivoEnCurso,
    capitalMayorCentavos: _max.capitalMaximo === null ? null : aCentavos(_max.capitalMaximo),
  });
  return razon === null ? null : textoSinEfectivo(razon, reglas);
}

module.exports = { motivoSinEfectivo };
