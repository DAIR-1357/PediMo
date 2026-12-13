// Avisos del procesador de tarjeta: /api/pagos/...
// El aviso solo dice "revisa el pago X": el estado y el monto se consultan siempre al procesador (src/pagos/index.js).

const express = require("express");
const { ErrorEntrada } = require("../entrada");

const ID_PAGO = /^[\w-]{1,64}$/;

/**
 * @param alAprobar (pedido) => void: el pedido acaba de pasar a POR_CONFIRMAR
 * @param alPagarDeuda ({ repartidorId, montoCentavos }) => void: se contó la ficha de un repartidor
 */
function crearRutasPagos(pagos, { ahora = () => new Date(), alAprobar = () => {}, alPagarDeuda = () => {} } = {}) {
  const router = express.Router();

  // Mercado Pago reintenta si no recibe 200/201. Un aviso que no es de pago se acepta sin hacer nada.
  router.post("/webhook", async (req, res) => {
    if (!pagos.procesador.verificarAviso(req)) return res.status(401).json({ ok: false, error: "Firma inválida" });
    const tipo = req.query.type ?? req.body?.type;
    const idPago = String(req.query["data.id"] ?? req.body?.data?.id ?? "");
    if (tipo !== "payment" || !ID_PAGO.test(idPago)) return res.json({ ok: true });
    const pedido = await pagos.confirmarPago(idPago, { alPagarDeuda, ahora: ahora() });
    res.json({ ok: true });
    if (pedido) alAprobar(pedido);
  });

  // Solo en PEDIMO_PAGOS=simulado: la pantalla de prueba aprueba o rechaza, y se procesa como un aviso.
  if (typeof pagos.procesador.simular === "function") {
    router.post("/simulado/:idPreferencia", async (req, res) => {
      const aprobado = req.body?.aprobado;
      if (typeof aprobado !== "boolean") throw new ErrorEntrada("aprobado debe ser verdadero o falso");
      const idPago = pagos.procesador.simular(req.params.idPreferencia, aprobado);
      if (!idPago) throw new ErrorEntrada("Ese pago no existe", 404);
      const pedido = await pagos.confirmarPago(idPago, { alPagarDeuda, ahora: ahora() });
      res.json({ ok: true, aprobado: pedido !== null });
      if (pedido) alAprobar(pedido);
    });
  }

  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasPagos };
