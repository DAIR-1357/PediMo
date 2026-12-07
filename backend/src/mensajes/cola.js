// Cola de mensajes al cliente. El mensaje se guarda en la misma transacción que el pedido y se envía aparte:
// si Meta falla, el pedido queda registrado y el mensaje se reintenta.

const { ESTADOS_EN_CURSO } = require("../claveEntrega");
const { armarMensaje } = require("./textos");
const { ErrorEnvio } = require("./whatsapp");

const MINUTO_MS = 60_000;
// Espera después de cada intento. Se aparta antes de enviar: si el servidor se apaga a la mitad, se reintenta solo.
const ESPERAS_MS = [MINUTO_MS / 2, 2 * MINUTO_MS, 5 * MINUTO_MS, 10 * MINUTO_MS, MINUTO_MS];
const MAX_INTENTOS = ESPERAS_MS.length;
const CADA_MS = 3_000;

const INCLUIR_PEDIDO = {
  pedido: {
    include: {
      restaurante: { select: { nombre: true } },
      repartidor: { select: { nombre: true } },
      productos: { include: { producto: { select: { nombre: true } } }, orderBy: { id: "asc" } },
    },
  },
};

/** Llamar dentro de la transacción que cambia el pedido. */
const encolarMensaje = (tx, pedidoId, tipo, ahora) =>
  tx.mensajeCliente.create({ data: { pedidoId, tipo, creadoEn: ahora, proximoIntento: ahora } });

/** Solo cambia los que siguen pendientes: durante el envío pudo reemplazarse, o Meta avisar que se entregó. */
const terminar = (prisma, id, data) => prisma.mensajeCliente.updateMany({ where: { id, estado: "PENDIENTE" }, data });

/** @param mensaje como se leyó después de apartarlo: con este intento ya contado */
async function enviarUno(prisma, { id, tipo, intentos, pedido }, enviar) {
  if (!ESTADOS_EN_CURSO.includes(pedido.estado) || pedido.tokenCliente === null) {
    await terminar(prisma, id, { estado: "FALLIDO", error: "El pedido ya terminó" });
    return;
  }
  let enviado;
  try {
    enviado = await enviar({
      idMensaje: id,
      telefono: pedido.clienteTelefono,
      token: pedido.tokenCliente,
      ...armarMensaje(tipo, pedido),
    });
  } catch (e) {
    const error = e instanceof ErrorEnvio ? e.message : `Error interno: ${e.name}`;
    const definitivo = e.definitivo === true || intentos >= MAX_INTENTOS;
    await terminar(prisma, id, { error, ...(definitivo ? { estado: "FALLIDO" } : {}) });
    return;
  }
  await terminar(prisma, id, { estado: "ENVIADO", idMeta: enviado.idMeta, error: null });
}

/** Envía los mensajes cuya hora ya llegó, uno por uno. */
async function procesarCola(prisma, { enviar, ahora }) {
  for (;;) {
    const momento = ahora();
    const siguiente = await prisma.mensajeCliente.findFirst({
      where: { estado: "PENDIENTE", proximoIntento: { lte: momento } },
      orderBy: [{ proximoIntento: "asc" }, { id: "asc" }],
      select: { id: true, intentos: true },
    });
    if (!siguiente) return;
    const { id, intentos } = siguiente;
    if (intentos >= MAX_INTENTOS) {
      await terminar(prisma, id, { estado: "FALLIDO" }); // el servidor se apagó durante el último intento
      continue;
    }
    // Comparar `intentos` evita que dos procesos envíen el mismo.
    const { count } = await prisma.mensajeCliente.updateMany({
      where: { id, intentos, estado: "PENDIENTE" },
      data: { intentos: intentos + 1, proximoIntento: new Date(momento.getTime() + ESPERAS_MS[intentos]) },
    });
    if (count === 0) continue;
    // El pedido se lee después de apartar el mensaje: con el teléfono y el enlace vigentes.
    const mensaje = await prisma.mensajeCliente.findUnique({ where: { id }, include: INCLUIR_PEDIDO });
    if (mensaje?.estado === "PENDIENTE") await enviarUno(prisma, mensaje, enviar);
  }
}

/** Revisa la cola mientras el servidor esté encendido. */
function iniciarCola(prisma, { enviar, ahora = () => new Date(), cadaMs = CADA_MS }) {
  const ciclo = async () => {
    try {
      await procesarCola(prisma, { enviar, ahora });
    } catch (e) {
      console.error(`Cola de mensajes: ${e.name}${e.code ? ` ${e.code}` : ""}`); // el detalle puede llevar datos del cliente
    }
    setTimeout(ciclo, cadaMs).unref();
  };
  ciclo();
}

module.exports = { MAX_INTENTOS, encolarMensaje, procesarCola, iniciarCola };
