// El cliente cancela un pedido con tarjeta que el negocio ya aceptó. Paga una parte de los productos (calculos/cancelacion.js).
//   A domicilio: hasta que el repartidor lo recoge. Para recoger en el local: hasta que el negocio avisa que está listo.
//   El porcentaje es el que se guardó en el pedido. La causa queda en DESISTIO y no pasa por el administrador.

const { aCentavos } = require("./calculos/dinero");
const { calcularCargo } = require("./calculos/cancelacion");
const { totalCliente } = require("./calculos/montosPedido");
const { repartirDevolucion } = require("./calculos/saldo");
const { estaApartado } = require("./programados");

const desistio = (p) => p.causaCancelacion === "DESISTIO";

const montosGuardados = (p) => ({
  montoComidaCentavos: aCentavos(p.montoComida),
  comisionCentavos: aCentavos(p.comisionRestaurante),
  tarifaClienteCentavos: aCentavos(p.tarifaCliente),
  pagoRepartidorCentavos: aCentavos(p.pagoRepartidor),
  comisionEnvioCentavos: aCentavos(p.comisionEnvio),
  cuotaServicioCentavos: aCentavos(p.cuotaServicio),
  propinaCentavos: aCentavos(p.propina),
  cargoPrioridadCentavos: aCentavos(p.cargoPrioridad),
  descuentoCuponCentavos: aCentavos(p.descuentoCupon),
  saldoUsadoCentavos: aCentavos(p.saldoUsado),
});

/** Se le asignó en automático y todavía no dice que va: si el cliente cancela, ese envío no se cobra ni se paga. */
const sinConfirmar = (p) => p.estado === "ASIGNADO" && p.confirmarAntesDe !== null;

/** Cargo y devolución de un pedido guardado, con o sin cancelar. La devolución va primero a su tarjeta y lo demás a su saldo. */
function cargoDe(p) {
  const montos = montosGuardados(p);
  const cargo = calcularCargo({ ...montos, porcentaje: p.porcentajeCancelacion, conRepartidor: p.repartidorId !== null && !sinConfirmar(p) });
  const tarjetaCentavos = totalCliente(montos) - montos.saldoUsadoCentavos;
  return { ...cargo, ...repartirDevolucion({ devolucionCentavos: Math.max(0, cargo.devolucionCentavos), tarjetaCentavos }) };
}

const enTiempo = (p) =>
  p.tipoEntrega === "RECOGER" ? p.estado === "PENDIENTE" && p.listoEn === null : (p.estado === "PENDIENTE" && !estaApartado(p)) || p.estado === "ASIGNADO";

/** Lo que ve el cliente antes de decidir: { cargoCentavos, devolucionCentavos }. null: no se puede, o no se le devolvería nada. */
function cancelacionConCargo(p) {
  if (p.metodoPago !== "TARJETA" || p.porcentajeCancelacion === null || !enTiempo(p)) return null;
  const { cargoCentavos, devolucionCentavos } = cargoDe(p);
  return devolucionCentavos > 0 ? { cargoCentavos, devolucionCentavos } : null;
}

/**
 * Lo que se cobró de verdad por un pedido, en centavos: de aquí salen el corte, la cuenta del repartidor y el reporte.
 * Casi siempre, los montos guardados. Si el cliente desistió, solo lo que pagó.
 */
function montosCobrados(p) {
  const montos = montosGuardados(p);
  if (!desistio(p)) return montos;
  const { productosCentavos, comisionCentavos, conEnvio } = cargoDe(p);
  return {
    ...montos,
    montoComidaCentavos: productosCentavos,
    comisionCentavos,
    ...(conEnvio ? {} : { tarifaClienteCentavos: 0, pagoRepartidorCentavos: 0, comisionEnvioCentavos: 0 }),
    propinaCentavos: 0,
    cargoPrioridadCentavos: 0,
    descuentoCuponCentavos: 0,
    saldoUsadoCentavos: 0,
  };
}

/** Columnas de Pedido que usan cargoDe() y montosCobrados(). */
const CAMPOS_COBRO = Object.freeze({
  repartidorId: true, montoComida: true, comisionRestaurante: true, tarifaCliente: true, pagoRepartidor: true, comisionEnvio: true, cuotaServicio: true,
  propina: true, cargoPrioridad: true, descuentoCupon: true, saldoUsado: true, causaCancelacion: true, porcentajeCancelacion: true,
});

module.exports = { sinConfirmar, CAMPOS_COBRO, cancelacionConCargo, cargoDe, desistio, montosCobrados };
