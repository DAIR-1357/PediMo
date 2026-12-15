// Pedidos que el cliente recoge en el negocio. Solo de la app y pagados con tarjeta: no hay repartidor, envío, propina ni prioridad.
//   PENDIENTE (el negocio lo prepara) → el negocio avisa que está listo (listoEn) → ENTREGADO con la clave del cliente.
//   Si nadie pasa por él en MINUTOS_PARA_RECOGER desde que está listo, el negocio lo reporta: CANCELADO y por resolver.
//   Como en los envíos con tarjeta, el negocio cobra igual y el administrador decide la causa (calculos/cancelacion.js).

const { sinSecretos } = require("./claveEntrega");
const { desistio } = require("./desistir");
const { ErrorEntrada } = require("./entrada");
const { estaApartado } = require("./programados");
const { revisarClave } = require("./sincronizacion");

const MINUTOS_PARA_RECOGER = 60;
const DIRECCION_RECOGER = "Recoge en el local"; // va en clienteDireccion, que es obligatoria
const MOTIVO_NO_RECOGIDO = "Nadie pasó por el pedido";
const MOTIVO_MENOR = "Quien pasó por él es menor de edad o no se identificó";

const esRecoger = (p) => p.tipoEntrega === "RECOGER";

/** Hasta cuándo lo guarda el negocio; después lo puede reportar. null si todavía no está listo. */
const limiteRecoger = (p) => (!esRecoger(p) || p.listoEn == null ? null : new Date(p.listoEn.getTime() + MINUTOS_PARA_RECOGER * 60_000));

/** Bloquea la fila: dos toques a la vez se atienden uno por uno. */
async function buscarPropio(tx, { pedidoId, restauranteId }) {
  await tx.$queryRaw`SELECT id FROM pedidos WHERE id = ${pedidoId} AND "restauranteId" = ${restauranteId} FOR UPDATE`;
  const pedido = await tx.pedido.findFirst({ where: { id: pedidoId, restauranteId } });
  if (!pedido) throw new ErrorEntrada("Pedido no encontrado", 404);
  return pedido;
}

async function buscarPorRecoger(tx, datos) {
  const pedido = await buscarPropio(tx, datos);
  if (!esRecoger(pedido)) throw new ErrorEntrada("Este pedido lo entrega un repartidor", 409);
  return pedido;
}

function exigirPendiente(pedido) {
  if (pedido.estado === "POR_CONFIRMAR") throw new ErrorEntrada("Primero acepta el pedido", 409);
  if (pedido.estado !== "PENDIENTE") throw new ErrorEntrada("Este pedido ya terminó", 409);
}

async function cambiar(tx, anterior, data, accion, { usuario = `restaurante:${anterior.restauranteId}` }) {
  const pedido = await tx.pedido.update({ where: { id: anterior.id }, data });
  await tx.auditoria.create({
    data: {
      entidad: "Pedido", entidadId: String(anterior.id), accion, valorAnterior: sinSecretos(anterior), valorNuevo: sinSecretos(pedido), usuario,
    },
  });
}

// Las tres van dentro de prisma.$transaction. Repetir una que ya se hizo no cambia nada: { repetido: true }.

/** También en los envíos, hasta que el repartidor lo recoge: ahí es un aviso opcional para él y no cambia nada más. */
async function marcarListo(tx, datos) {
  const pedido = await buscarPropio(tx, datos);
  if (pedido.listoEn !== null) return { repetido: true };
  if (estaApartado(pedido)) throw new ErrorEntrada("Todavía no lo prepares: el cliente lo puede cancelar", 409);
  if (pedido.estado === "RECOGIDO") throw new ErrorEntrada("El repartidor ya lo recogió", 409);
  if (pedido.estado !== "ASIGNADO") exigirPendiente(pedido);
  await cambiar(tx, pedido, { listoEn: datos.ahora }, "LISTO PARA RECOGER", datos);
  return { repetido: false };
}

/** @returns {{ repetido:boolean, razon?:string }} razon: la clave no sirvió. No lanza: el intento fallido se debe guardar */
async function entregarEnLocal(tx, datos) {
  const pedido = await buscarPorRecoger(tx, datos);
  if (pedido.estado === "ENTREGADO") return { repetido: true };
  exigirPendiente(pedido);
  if (pedido.requiereEdad && !datos.edadConfirmada) throw new ErrorEntrada("Lleva alcohol: revisa su identificación y confirma que es mayor de edad", 409);
  const rechazo = await revisarClave(tx, pedido, datos.claveEntrega, datos.usuario ?? `restaurante:${datos.restauranteId}`);
  if (rechazo) return { repetido: false, razon: rechazo.razon };
  await cambiar(tx, pedido, { estado: "ENTREGADO", entregadoEn: datos.ahora, listoEn: pedido.listoEn ?? datos.ahora, ...(pedido.requiereEdad ? { edadRevisadaEn: datos.ahora } : {}) }, "CAMBIO_ESTADO PENDIENTE → ENTREGADO", datos);
  return { repetido: false };
}

/** @param datos.menor llegó, pero es menor de edad o no se identificó: no hay que esperar */
async function reportarNoRecogido(tx, datos) {
  const pedido = await buscarPorRecoger(tx, datos);
  if (pedido.porResolver || (pedido.causaCancelacion !== null && !desistio(pedido))) return { repetido: true };
  exigirPendiente(pedido);
  const menor = datos.menor === true;
  if (menor && !pedido.requiereEdad) throw new ErrorEntrada("Este pedido no lleva alcohol", 409);
  if (!menor) {
    const limite = limiteRecoger(pedido);
    if (limite === null) throw new ErrorEntrada("Primero avisa que el pedido está listo", 409);
    if (datos.ahora < limite) throw new ErrorEntrada(`Espera al cliente ${MINUTOS_PARA_RECOGER} minutos desde que avisaste que está listo`, 409);
  }
  await cambiar(tx, pedido, { estado: "CANCELADO", motivoCancelacion: menor ? MOTIVO_MENOR : MOTIVO_NO_RECOGIDO, menor, porResolver: true }, "CAMBIO_ESTADO PENDIENTE → CANCELADO", datos);
  return { repetido: false };
}

module.exports = { DIRECCION_RECOGER, MINUTOS_PARA_RECOGER, entregarEnLocal, esRecoger, limiteRecoger, marcarListo, reportarNoRecogido };
