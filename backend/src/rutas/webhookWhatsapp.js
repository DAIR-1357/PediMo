// Avisos de Meta sobre los mensajes enviados: /api/whatsapp/webhook
// Se monta antes de express.json(): la firma se calcula sobre el cuerpo tal como llegó.
// Meta repite los avisos y no garantiza el orden.

const crypto = require("node:crypto");
const express = require("express");
const { ID_MAXIMO } = require("../entrada");

function iguales(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

const firmar = (cuerpo, secreto) => `sha256=${crypto.createHmac("sha256", secreto).update(cuerpo).digest("hex")}`;

const lista = (valor) => (Array.isArray(valor) ? valor : []);

/** Solo los avisos de estado. Ignora lo demás, como los mensajes que escriba el cliente. */
function leerEstados(datos) {
  return lista(datos?.entry)
    .flatMap((e) => lista(e?.changes))
    .flatMap((c) => lista(c?.value?.statuses))
    .filter((s) => typeof s?.id === "string" && s.id !== "" && !s.id.includes("\0"));
}

async function aplicarEstado(prisma, s) {
  const id = Number(s.biz_opaque_callback_data);
  const where = {
    OR: [
      { idMeta: s.id },
      // El aviso puede llegar antes de guardar idMeta, o perderse la respuesta del envío.
      ...(Number.isInteger(id) && id > 0 && id <= ID_MAXIMO ? [{ id, idMeta: null }] : []),
    ],
  };
  if (s.status === "delivered" || s.status === "read") {
    await prisma.mensajeCliente.updateMany({ where, data: { estado: "ENTREGADO", error: null } });
  } else if (s.status === "failed") {
    const codigo = Number.isInteger(s.errors?.[0]?.code) ? s.errors[0].code : "desconocido";
    await prisma.mensajeCliente.updateMany({
      where: { ...where, estado: { in: ["PENDIENTE", "ENVIADO"] } }, // un "falló" atrasado no borra un "entregado"
      data: { estado: "FALLIDO", error: `No entregado, código ${codigo}` },
    });
  }
}

function crearWebhookWhatsapp(prisma, { tokenWebhook, secretoApp }) {
  const router = express.Router();

  // Meta lo llama al configurar el webhook.
  router.get("/", (req, res) => {
    const { "hub.mode": modo, "hub.verify_token": token, "hub.challenge": reto } = req.query;
    const valido = modo === "subscribe" && typeof token === "string" && typeof reto === "string" && iguales(token, tokenWebhook);
    if (!valido) return res.sendStatus(403);
    res.type("text/plain").send(reto);
  });

  router.post("/", express.raw({ type: () => true, limit: "4mb" }), async (req, res) => {
    const cuerpo = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    if (!iguales(req.get("X-Hub-Signature-256") ?? "", firmar(cuerpo, secretoApp))) return res.sendStatus(401);
    let datos;
    try {
      datos = JSON.parse(cuerpo.toString("utf8"));
    } catch {
      return res.sendStatus(400);
    }
    for (const s of leerEstados(datos)) await aplicarEstado(prisma, s); // si falla la base responde 500 y Meta reintenta
    res.sendStatus(200);
  });

  return router;
}

module.exports = { crearWebhookWhatsapp, firmar };
