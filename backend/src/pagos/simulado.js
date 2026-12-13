// Procesador de tarjeta de mentira, para desarrollo y pruebas. Misma forma que mercadoPago.js.
// La app abre una pantalla (#/c/pago-simulado/...) que llama POST /api/pagos/simulado/:idPreferencia.

const crypto = require("node:crypto");

function crearSimulado(config = { urlApp: "http://localhost:5173" }) {
  const preferencias = new Map(); // idPreferencia → { pedidoId o deudaId, totalCentavos }
  const pagos = new Map(); // idPago → { ...pago }

  const urlDe = (idPreferencia) => `${config.urlApp}/#/c/pago-simulado/${idPreferencia}`;

  return {
    proveedor: "simulado",

    async crearPreferencia({ pedidoId, totalCentavos }) {
      const idPreferencia = `sim-${crypto.randomUUID()}`;
      preferencias.set(idPreferencia, { pedidoId, totalCentavos });
      return { idPreferencia, url: urlDe(idPreferencia) };
    },

    async crearFicha({ deudaId, totalCentavos }) {
      const idPreferencia = `sim-deuda-${crypto.randomUUID()}`; // la pantalla sabe por el nombre a dónde regresar
      preferencias.set(idPreferencia, { deudaId, totalCentavos });
      return { idPreferencia, url: urlDe(idPreferencia) };
    },

    urlDe: async (idPreferencia) => urlDe(idPreferencia),

    /** Lo que haría el cliente en la página de Mercado Pago. @returns idPago, o null si la preferencia no existe */
    simular(idPreferencia, aprobado) {
      const preferencia = preferencias.get(idPreferencia);
      if (!preferencia) return null;
      const idPago = String(1000000 + pagos.size + 1);
      // Comisión de ejemplo: 3.49% + IVA, redondeada al centavo.
      const comisionCentavos = Math.round((preferencia.totalCentavos * 349 * 116) / 1_000_000);
      pagos.set(idPago, { idPago, estado: aprobado ? "APROBADO" : "RECHAZADO", pedidoId: preferencia.pedidoId, ...(preferencia.deudaId ? { deudaId: preferencia.deudaId } : {}), moneda: "MXN", totalCentavos: preferencia.totalCentavos, comisionCentavos });
      return idPago;
    },

    async consultarPago(idPago) {
      const pago = pagos.get(idPago);
      if (!pago) throw new Error(`Pago simulado ${idPago} no existe`);
      return { ...pago, devueltoCentavos: pago.devueltoCentavos ?? 0, ...(pago.reembolsado ? { estado: "REEMBOLSADO" } : {}) };
    },

    async reembolsar(idPago, centavos = null) {
      const pago = pagos.get(idPago);
      if (!pago) throw new Error(`Pago simulado ${idPago} no existe`);
      pago.devueltoCentavos = centavos === null ? pago.totalCentavos : (pago.devueltoCentavos ?? 0) + centavos;
      if (pago.devueltoCentavos >= pago.totalCentavos) pago.reembolsado = true;
    },

    verificarAviso: () => true,
    reembolsado: (idPago) => pagos.get(idPago)?.reembolsado === true,
  };
}

module.exports = { crearSimulado };
