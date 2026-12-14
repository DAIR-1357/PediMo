// API REST de Mercado Pago (Checkout Pro), sin SDK. Solo habla con Mercado Pago: no toca la base de datos.
// Documentación: https://www.mercadopago.com.mx/developers/es/reference

const crypto = require("node:crypto");
const { aCentavos, aPesos } = require("../calculos/dinero");

const API = "https://api.mercadopago.com";
const ESPERA_MS = 15000;
const MINUTOS_PREFERENCIA = 30; // Igual que el vencimiento de PAGO_PENDIENTE (src/vencimientos.js)

/** Referencia de la ficha de un repartidor. La de un pedido es solo su número. */
const REFERENCIA_DEUDA = /^deuda-([1-9]\d{0,9})$/;
// En una ficha solo se paga en tienda.
const SIN_FICHA = ["credit_card", "debit_card", "prepaid_card", "bank_transfer", "atm"];

const ESTADOS = Object.freeze({ approved: "APROBADO", rejected: "RECHAZADO", cancelled: "RECHAZADO", refunded: "REEMBOLSADO" });

class ErrorProcesador extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = "ErrorProcesador";
  }
}

/**
 * Valida la firma del aviso (encabezado x-signature): HMAC-SHA256 de "id:<data.id>;request-id:<x-request-id>;ts:<ts>;".
 * Función pura. @returns true si la firma corresponde al secreto
 */
function firmaValida({ firma, idSolicitud, idDato, secreto }) {
  if (typeof firma !== "string" || typeof idDato !== "string" || !secreto) return false;
  const partes = Object.fromEntries(firma.split(",").map((p) => p.trim().split("=").map((x) => x.trim())));
  if (!partes.ts || !partes.v1 || !/^[0-9a-f]{64}$/.test(partes.v1)) return false;
  const id = /^[a-z0-9]+$/i.test(idDato) ? idDato.toLowerCase() : idDato;
  const manifiesto = `id:${id};${idSolicitud ? `request-id:${idSolicitud};` : ""}ts:${partes.ts};`;
  const esperada = crypto.createHmac("sha256", secreto).update(manifiesto).digest("hex");
  return crypto.timingSafeEqual(Buffer.from(esperada), Buffer.from(partes.v1));
}

/** Suma de las comisiones del pago, en centavos. Mercado Pago las da en pesos con decimales. */
function comisionDe(pago) {
  return (pago.fee_details ?? []).reduce((total, f) => total + aCentavos(Number(f.amount).toFixed(2)), 0);
}

function crearMercadoPago(config, { consultar = fetch } = {}) {
  async function llamar(ruta, { metodo = "GET", cuerpo, idempotencia } = {}) {
    const r = await consultar(`${API}${ruta}`, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${config.token}`,
        ...(cuerpo ? { "Content-Type": "application/json" } : {}),
        ...(idempotencia ? { "X-Idempotency-Key": idempotencia } : {}),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
      signal: AbortSignal.timeout(ESPERA_MS),
    });
    if (!r.ok) throw new ErrorProcesador(`Mercado Pago respondió ${r.status} en ${ruta.split("?")[0]}`);
    return r.json();
  }

  return {
    proveedor: "mercadopago",

    /** @returns { idPreferencia, url } */
    async crearPreferencia({ pedidoId, negocio, totalCentavos, ahora }) {
      const vence = new Date(ahora.getTime() + MINUTOS_PREFERENCIA * 60_000);
      const volver = `${config.urlApp}/#/c/pedido/${pedidoId}`;
      const p = await llamar("/checkout/preferences", {
        metodo: "POST",
        idempotencia: `preferencia-${pedidoId}`,
        cuerpo: {
          // El precio es un número en la API de Mercado Pago; sale de centavos enteros con 2 decimales exactos.
          items: [{ id: String(pedidoId), title: `Pedido ${pedidoId} de ${negocio} en Pedimo`, quantity: 1, currency_id: "MXN", unit_price: Number(aPesos(totalCentavos)) }],
          external_reference: String(pedidoId),
          notification_url: `${config.urlApi}/api/pagos/webhook`,
          back_urls: { success: volver, failure: volver, pending: volver },
          auto_return: "approved",
          // Sin efectivo en tienda: el pedido no puede esperar días a que se pague en OXXO.
          payment_methods: { excluded_payment_types: [{ id: "ticket" }, { id: "atm" }], installments: 1 },
          expires: true,
          expiration_date_to: vence.toISOString(),
          statement_descriptor: "PEDIMO",
        },
      });
      return { idPreferencia: p.id, url: p.init_point };
    },

    /** Ficha para pagar en tienda lo que debe un repartidor. @returns { idPreferencia, url } */
    async crearFicha({ deudaId, totalCentavos, venceEn }) {
      const volver = `${config.urlApp}/#/cierre`;
      const p = await llamar("/checkout/preferences", {
        metodo: "POST",
        idempotencia: `ficha-${deudaId}`,
        cuerpo: {
          items: [{ id: `deuda-${deudaId}`, title: "Pago de tu cuenta de repartidor en Pedimo", quantity: 1, currency_id: "MXN", unit_price: Number(aPesos(totalCentavos)) }],
          external_reference: `deuda-${deudaId}`,
          notification_url: `${config.urlApi}/api/pagos/webhook`,
          back_urls: { success: volver, failure: volver, pending: volver },
          payment_methods: { excluded_payment_types: SIN_FICHA.map((id) => ({ id })), installments: 1 },
          expires: true,
          expiration_date_to: venceEn.toISOString(),
          date_of_expiration: venceEn.toISOString(), // la de la ficha ya generada
        },
      });
      return { idPreferencia: p.id, url: p.init_point };
    },

    /** Página de pago de una preferencia ya creada. */
    async urlDe(idPreferencia) {
      return (await llamar(`/checkout/preferences/${encodeURIComponent(idPreferencia)}`)).init_point;
    },

    /**
     * @returns { idPago, estado: "APROBADO"|"RECHAZADO"|"REEMBOLSADO"|"PENDIENTE", pedidoId, totalCentavos, comisionCentavos, devueltoCentavos }
     *   y deudaId solo si es la ficha de un repartidor
     */
    async consultarPago(idPago) {
      const p = await llamar(`/v1/payments/${encodeURIComponent(idPago)}`);
      const estado = ESTADOS[p.status] ?? "PENDIENTE";
      const deuda = REFERENCIA_DEUDA.exec(p.external_reference ?? "");
      return {
        idPago: String(p.id),
        estado,
        pedidoId: Number(p.external_reference),
        ...(deuda ? { deudaId: Number(deuda[1]) } : {}),
        moneda: p.currency_id,
        totalCentavos: aCentavos(Number(p.transaction_amount).toFixed(2)),
        comisionCentavos: comisionDe(p),
        devueltoCentavos: aCentavos(Number(p.transaction_amount_refunded ?? 0).toFixed(2)),
      };
    },

    /** @param centavos sin él se devuelve todo. El monto va en pesos, como unit_price */
    /** @param acumulado lo devuelto en total al terminar. Va en la clave: dos devoluciones iguales del mismo pago no son la misma */
    async reembolsar(idPago, centavos = null, acumulado = centavos) {
      const parcial = centavos !== null;
      await llamar(`/v1/payments/${encodeURIComponent(idPago)}/refunds`, {
        metodo: "POST",
        cuerpo: parcial ? { amount: Number(aPesos(centavos)) } : {},
        idempotencia: parcial ? `reembolso-${idPago}-${acumulado}` : `reembolso-${idPago}`,
      });
    },

    verificarAviso(req) {
      return firmaValida({
        firma: req.get("x-signature"),
        idSolicitud: req.get("x-request-id"),
        idDato: String(req.query["data.id"] ?? req.body?.data?.id ?? ""),
        secreto: config.secretoWebhook,
      });
    },
  };
}

module.exports = { crearMercadoPago, firmaValida, comisionDe, ErrorProcesador };
