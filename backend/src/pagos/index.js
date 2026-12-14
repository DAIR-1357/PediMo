// Cobro con tarjeta de los pedidos de la app. Une el procesador (Mercado Pago o simulado) con la base de datos.
// Regla: un pedido con tarjeta solo pasa a POR_CONFIRMAR cuando el procesador confirma un pago aprobado
// por el total exacto. Lo que diga la app o la URL de regreso no cuenta.

const { aCentavos, aPesos } = require("../calculos/dinero");
const { montosPedido } = require("../calculos/montosPedido");
const { cargoDe, desistio } = require("../desistir");
const { crearDeudas } = require("./deudas");
const { ESTADOS_SIN_COBRO, pagoRetenido } = require("./estados");
const { crearMercadoPago } = require("./mercadoPago");
const { crearReembolsos } = require("./reembolsos");
const { crearSimulado } = require("./simulado");

/** @param pago el aprobado del pedido. Si el cliente desistió solo se le devuelve una parte, una vez. */
const debeReembolsarse = (pedido, pago) => ESTADOS_SIN_COBRO.includes(pedido.estado) && !pagoRetenido(pedido) && !(desistio(pedido) && pago.montoDevuelto !== null);

/**
 * @param config lo que devuelve leerPagos(). Con modo apagado devuelve null: la app solo acepta efectivo.
 * @param opciones.procesador para las pruebas
 * @param opciones.alAprobar (pedido) => void: avisos al negocio, después de guardar
 */
function crearPagos(config, prisma, { procesador = null, alAprobar = () => {}, registrarError = console.error, consultar } = {}) {
  if (config.modo === "apagado" && !procesador) return null;
  const p = procesador ?? (config.modo === "simulado" ? crearSimulado(config) : crearMercadoPago(config, { consultar }));

  /** Devuelve un cobro. Si ya estaba devuelto (por ejemplo, desde el panel del procesador), cuenta como hecho. */
  async function devolver(idPago) {
    try {
      await p.reembolsar(idPago);
    } catch (error) {
      const info = await p.consultarPago(idPago).catch(() => null);
      if (info?.estado !== "REEMBOLSADO") throw error;
    }
  }

  /** Deja devuelto ese total acumulado. Primero ve cuánto va: si se perdió la respuesta anterior, no la repite. */
  async function devolverHasta(idPago, centavos) {
    const { devueltoCentavos } = await p.consultarPago(idPago);
    if (devueltoCentavos < centavos) await p.reembolsar(idPago, centavos - devueltoCentavos, centavos);
  }

  /** El cliente canceló con cargo: el pago sigue APROBADO y se anota lo que se le devolvió. */
  async function devolverDesistido({ id, idPago, pedido }) {
    const { aTarjetaCentavos: devolucionCentavos } = cargoDe(pedido); // lo demás regresó a su saldo
    await devolverHasta(idPago, devolucionCentavos);
    const { count } = await prisma.pago.updateMany({ where: { id, montoDevuelto: null }, data: { montoDevuelto: aPesos(devolucionCentavos) } });
    if (count === 0) return; // Otro intento a la vez ya lo guardó
    await prisma.auditoria.create({
      data: { entidad: "Pago", entidadId: String(id), accion: "REEMBOLSO PARCIAL", valorNuevo: { pedidoId: pedido.id, idPago, devolucionCentavos }, usuario: "sistema" },
    });
  }

  const deudas = crearDeudas(prisma, p, { registrarError });
  const reembolsos = crearReembolsos(prisma, { devolverHasta, registrarError });
  /** Lo que se cobra a la tarjeta: sin lo que el cliente pagó con su saldo. */
  const totalDe = (pedido) => montosPedido(pedido).porPagarCentavos;

  return {
    modo: config.modo,
    procesador: p,
    /** Ficha para que un repartidor pague en tienda lo que debe (deudas.js). */
    crearFicha: deudas.crearFicha,
    /** Devuelve a la tarjeta lo que falte de los reembolsos por reporte de un pedido (reembolsos.js). */
    devolverReembolsos: reembolsos.devolver,

    /** Crea el cobro del pedido recién guardado. @returns la URL donde el cliente paga */
    async iniciar(pedido, ahora = new Date()) {
      const totalCentavos = totalDe(pedido);
      const negocio = pedido.restaurante?.nombre ?? "Pedimo";
      const { idPreferencia, url } = await p.crearPreferencia({ pedidoId: pedido.id, negocio, totalCentavos, ahora });
      await prisma.pago.create({ data: { pedidoId: pedido.id, proveedor: p.proveedor, idPreferencia, monto: aPesos(totalCentavos) } });
      return url;
    },

    /**
     * Revisa un pago con el procesador y actualiza el pedido. Idempotente: el mismo aviso dos veces no cambia nada.
     * Un rechazo no es definitivo: en la misma página de pago el cliente puede intentar con otra tarjeta.
     * Lanza si no pudo devolver un cobro de más: así el procesador repite el aviso.
     * Si es la ficha de un repartidor, se cuenta en su cuenta y no toca ningún pedido.
     * @param opciones.alPagarDeuda ({ repartidorId, montoCentavos }) => void
     * @returns el pedido si pasó a POR_CONFIRMAR con este aviso; null si no cambió
     */
    async confirmarPago(idPago, { alPagarDeuda = () => {}, ahora = new Date() } = {}) {
      const info = await p.consultarPago(idPago);
      if (info.deudaId !== undefined) {
        const pagada = await deudas.confirmar(info, ahora);
        if (pagada) alPagarDeuda(pagada);
        return null;
      }
      if (!Number.isInteger(info.pedidoId) || info.pedidoId <= 0) return null;
      const resultado = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM pagos WHERE "pedidoId" = ${info.pedidoId} FOR UPDATE`;
        const pago = await tx.pago.findUnique({ where: { pedidoId: info.pedidoId }, include: { pedido: true } });
        if (!pago || !["APROBADO", "RECHAZADO"].includes(info.estado)) return null;
        if (pago.estado === "APROBADO" || pago.estado === "REEMBOLSADO") {
          // Ya hubo un cobro. Otro distinto es de más y se devuelve; un rechazo atrasado no cambia nada.
          return { cobroDeMas: info.estado === "APROBADO" && pago.idPago !== idPago, pagoId: pago.id };
        }
        const montoCorrecto = info.moneda === "MXN" && info.totalCentavos === aCentavos(pago.monto) && totalDe(pago.pedido) === aCentavos(pago.monto);
        if (info.estado === "RECHAZADO" || !montoCorrecto) {
          if (!montoCorrecto) registrarError(`Pago ${idPago} del pedido ${info.pedidoId}: el monto no coincide`);
          // Un pago aprobado con monto distinto se guarda para reembolsarlo; el pedido no avanza.
          await tx.pago.update({ where: { id: pago.id }, data: { estado: info.estado === "APROBADO" ? "APROBADO" : "RECHAZADO", idPago } });
          return { reembolsar: info.estado === "APROBADO", pedido: null };
        }
        await tx.pago.update({ where: { id: pago.id }, data: { estado: "APROBADO", idPago, comisionProcesador: aPesos(info.comisionCentavos) } });
        const { count } = await tx.pedido.updateMany({ where: { id: info.pedidoId, estado: "PAGO_PENDIENTE" }, data: { estado: "POR_CONFIRMAR" } });
        await tx.auditoria.create({
          data: { entidad: "Pago", entidadId: String(pago.id), accion: "APROBADO", valorNuevo: { idPago, pedidoId: info.pedidoId, montoCentavos: info.totalCentavos }, usuario: "sistema" },
        });
        // El pago llegó tarde: el pedido ya se canceló por tiempo o por el cliente. Se devuelve.
        if (count === 0) return { reembolsar: true, pedido: null };
        return { reembolsar: false, pedido: await tx.pedido.findUnique({ where: { id: info.pedidoId }, include: { restaurante: { select: { nombre: true } } } }) };
      });
      if (!resultado) return null;
      if (resultado.cobroDeMas) {
        await devolver(idPago);
        await prisma.auditoria.create({
          data: { entidad: "Pago", entidadId: String(resultado.pagoId), accion: "COBRO DE MAS REEMBOLSADO", valorNuevo: { pedidoId: info.pedidoId, idPago }, usuario: "sistema" },
        });
      }
      if (resultado.reembolsar) await this.reembolsarPedido(info.pedidoId);
      if (resultado.pedido) alAprobar(resultado.pedido);
      return resultado.pedido ?? null;
    },

    /** Dónde se paga un cobro ya creado. @returns la URL, o null si el pedido no tiene cobro */
    async urlDe(pedidoId) {
      const pago = await prisma.pago.findUnique({ where: { pedidoId } });
      return pago ? p.urlDe(pago.idPreferencia) : null;
    },

    /**
     * Devuelve el pago aprobado de un pedido: completo o, si el cliente desistió, lo que pasa del cargo. Nunca lanza: si el procesador falla, el pago queda APROBADO
     * con el pedido cancelado o rechazado, reintentarReembolsos() lo repite y el administrador lo ve en Pedidos.
     * @returns true si quedó devuelto
     */
    async reembolsarPedido(pedidoId) {
      try {
        const pago = await prisma.pago.findUnique({ where: { pedidoId }, include: { pedido: true } });
        if (!pago || pago.estado !== "APROBADO" || !pago.idPago || pagoRetenido(pago.pedido)) return false;
        if (desistio(pago.pedido)) {
          if (pago.montoDevuelto === null) await devolverDesistido(pago);
          return true;
        }
        await devolver(pago.idPago);
        const { count } = await prisma.pago.updateMany({ where: { id: pago.id, estado: "APROBADO" }, data: { estado: "REEMBOLSADO" } });
        if (count === 0) return true; // Otro intento a la vez ya lo guardó
        await prisma.auditoria.create({
          data: { entidad: "Pago", entidadId: String(pago.id), accion: "REEMBOLSADO", valorNuevo: { pedidoId, idPago: pago.idPago }, usuario: "sistema" },
        });
        return true;
      } catch (error) {
        registrarError(`Reembolso del pedido ${pedidoId}: ${error.message}`);
        return false;
      }
    },

    /** Devuelve lo cobrado de los pedidos que no se harán y que no se pudo devolver en su momento. */
    async reintentarReembolsos() {
      const pendientes = await prisma.pago.findMany({
        where: { estado: "APROBADO", idPago: { not: null }, pedido: { estado: { in: ESTADOS_SIN_COBRO } } },
        include: { pedido: true },
        orderBy: { id: "asc" },
      });
      for (const pago of pendientes) if (debeReembolsarse(pago.pedido, pago)) await this.reembolsarPedido(pago.pedidoId);
      await reembolsos.reintentar();
    },
  };
}

module.exports = { crearPagos, debeReembolsarse, ESTADOS_SIN_COBRO };
