// Pedidos que se quedaron esperando. Corre cada minuto (index.js).
//   POR_CONFIRMAR sin respuesta del negocio en Parametros.minutosRespuestaNegocio: RECHAZADO (y reembolso si pagó con tarjeta).
//     Con SIN_RESPUESTA_PARA_CERRAR seguidos, además se cierra su tienda en la app hasta que la vuelva a abrir.
//     Uno programado puede llegar con el negocio cerrado o en pausa: el tiempo cuenta desde que abre.
//   PAGO_PENDIENTE por más de MINUTOS_PAGO: CANCELADO. No hubo cobro: no hay nada que reembolsar.
//   Programado y aceptado: se ofrece a los repartidores poco antes de su hora (src/programados.js). Ahí empiezan sus plazos.
//   Asignado en automático y sin confirmar: regresa a la lista (src/repartir.js). Va antes de cancelar: sus plazos siguieron corriendo.
//   PENDIENTE que ningún repartidor toma (los que el cliente recoge en el negocio no cuentan):
//     A los MINUTOS_AVISO_REPARTIDOR se avisa, una sola vez, a repartidores, negocio y cliente.
//     Si un repartidor lo toma y lo suelta, los plazos empiezan otra vez.
//     Si es de la app, a los Parametros.minutosSinRepartidor: CANCELADO (y reembolso). El cliente no paga nada y el repartidor no cobra.
//       Pedimo le abona al negocio Parametros.compensacionPorcentaje de los productos en su corte; en 0, nada.
//     El que registró el negocio no se cancela solo: el negocio trata directo con su cliente y puede cancelarlo.
//   ASIGNADO o RECOGIDO que no avanza: se avisa una vez al repartidor y queda a la vista del administrador (src/destrabar.js).

const { abonarBonos } = require("./bonos");
const { aCentavos, aPesos, aplicarPorcentaje } = require("./calculos/dinero");
const { cargarParametros } = require("./configuracion");
const { marcarAtorados } = require("./destrabar");
const { regresarExistencias } = require("./existencias");
const { inicioDeRespuesta } = require("./horario");
const { APARTADO, limiteParaOfrecer } = require("./programados");
const { MOTIVO_SIN_RESPUESTA, rechazarPedidoApp } = require("./rutas/pedidosAppRestaurante");
const { crearReparto } = require("./repartir");
const { avisarCliente } = require("./avisos/avisarCliente");
const { avisarCuenta } = require("./avisos/avisarCuenta");
const { TIENDA, pedidoCliente, pedidoNegocio, pedidoRepartidor } = require("./avisos/destinos");
const { bloquearRestaurante, auditar } = require("./rutas/admin/comun");

const MINUTO_MS = 60_000;
const MINUTOS_PAGO = 30;
const MINUTOS_AVISO_REPARTIDOR = 5;
const SIN_RESPUESTA_PARA_CERRAR = 2;
const UN_DIA_MS = 24 * 60 * MINUTO_MS;
const CADA_MS = 60_000;
const REEMBOLSOS_CADA_MS = 10 * 60_000;

const MOTIVO_SIN_PAGO = "No se completó el pago";
const MOTIVO_SIN_REPARTIDOR = "Ningún repartidor pudo tomar el pedido";

const hace = (ahora, minutos) => new Date(ahora.getTime() - minutos * MINUTO_MS);
const INCLUIR_NOMBRE = { restaurante: { select: { id: true, nombre: true } } };

/** Cierra la tienda si sus últimos pedidos de la app vencieron sin respuesta. @returns true si la cerró */
async function cerrarSiNoResponde(tx, restauranteId, ahora) {
  const ultimos = await tx.pedido.findMany({
    // Los que el cliente canceló antes de que respondiera no dicen nada del negocio.
    where: { restauranteId, origen: "APP", OR: [{ estado: "RECHAZADO" }, { aceptadoEn: { not: null } }] },
    select: { motivoRechazo: true },
    orderBy: { id: "desc" },
    take: SIN_RESPUESTA_PARA_CERRAR,
  });
  if (ultimos.length < SIN_RESPUESTA_PARA_CERRAR || ultimos.some((p) => p.motivoRechazo !== MOTIVO_SIN_RESPUESTA)) return false;
  const { count } = await tx.restaurante.updateMany({ where: { id: restauranteId, abierto: true }, data: { abierto: false, cerradoSinRespuestaEn: ahora } });
  if (count === 0) return false;
  await auditar(tx, { entidad: "Restaurante", entidadId: restauranteId, accion: "CERRADO_SIN_RESPUESTA", valorNuevo: { abierto: false }, usuario: "sistema" });
  return true;
}

/** El plazo se acaba también cuando llega la hora de entrega, por si el negocio movió su horario. */
const sinTiempoDeResponder = (limite, ahora) => ({ programadoPara, actualizadoEn, restaurante }) =>
  programadoPara === null || programadoPara <= ahora || inicioDeRespuesta(restaurante, actualizadoEn) <= limite;

async function vencerSinRespuesta(prisma, ahora, { minutosRespuestaNegocio }, pagos) {
  // actualizadoEn: cuando pasó a POR_CONFIRMAR (al crearlo, o al aprobarse el pago con tarjeta).
  const limite = hace(ahora, minutosRespuestaNegocio);
  const esperando = await prisma.pedido.findMany({
    where: { estado: "POR_CONFIRMAR", actualizadoEn: { lte: limite } },
    select: { id: true, restauranteId: true, programadoPara: true, actualizadoEn: true, restaurante: { select: { horario: true, fechasEspeciales: true, pausadoHasta: true } } },
    orderBy: { id: "asc" },
  });
  const sinRespuesta = esperando.filter(sinTiempoDeResponder(limite, ahora));
  const rechazados = [];
  const cerrados = [];
  for (const { id, restauranteId } of sinRespuesta) {
    const { pedido, cerrado } = await prisma.$transaction(async (tx) => {
      await bloquearRestaurante(tx, restauranteId); // como al abrir o cerrar la tienda
      const rechazado = await rechazarPedidoApp(tx, { pedidoId: id, motivo: MOTIVO_SIN_RESPUESTA, usuario: "sistema" });
      return { pedido: rechazado, cerrado: rechazado !== null && (await cerrarSiNoResponde(tx, restauranteId, ahora)) };
    });
    if (!pedido) continue; // El negocio respondió mientras tanto
    if (pagos && pedido.metodoPago === "TARJETA") await pagos.reembolsarPedido(pedido.id);
    rechazados.push(pedido);
    if (cerrado) cerrados.push(restauranteId);
  }
  return { rechazados, cerrados };
}

/** No hubo cobro. @returns true si lo canceló; false si el pago llegó antes */
const cancelarSinPago = (prisma, id, motivo) =>
  prisma.$transaction(async (tx) => {
    const { count } = await tx.pedido.updateMany({ where: { id, estado: "PAGO_PENDIENTE" }, data: { estado: "CANCELADO", motivoCancelacion: motivo } });
    if (count > 0) await regresarExistencias(tx, id);
    return count > 0;
  });

async function vencerSinPago(prisma, ahora) {
  const sinPago = await prisma.pedido.findMany({ where: { estado: "PAGO_PENDIENTE", creadoEn: { lte: hace(ahora, MINUTOS_PAGO) } }, select: { id: true } });
  const cancelados = [];
  for (const { id } of sinPago) {
    if (await cancelarSinPago(prisma, id, MOTIVO_SIN_PAGO)) cancelados.push(await prisma.pedido.findUnique({ where: { id } }));
  }
  return cancelados;
}

/** La condición va en cada escritura: un repartidor puede tomarlo entre la consulta y el cambio. */
const SIN_TOMAR = { estado: "PENDIENTE", repartidorId: null, tipoEntrega: "ENVIO" };

/** Los plazos de uno programado cuentan desde que se ofreció. */
const ofrecidoAntesDe = (limite) => ({ OR: [{ programadoPara: null }, { ofrecidoEn: { lte: limite } }] });

/** Si un repartidor lo soltó, los plazos cuentan desde ese momento. */
const soltadoAntesDe = (limite) => ({ OR: [{ soltadoEn: null }, { soltadoEn: { lte: limite } }] });

async function cancelarSinRepartidor(prisma, ahora, { minutosSinRepartidor, compensacionPorcentaje }, pagos) {
  const limite = hace(ahora, minutosSinRepartidor);
  const vencidos = await prisma.pedido.findMany({
    where: { ...SIN_TOMAR, origen: "APP", aceptadoEn: { lte: limite }, AND: [soltadoAntesDe(limite), ofrecidoAntesDe(limite)] },
    select: { id: true, montoComida: true },
    orderBy: { id: "asc" },
  });
  const sinTomar = [];
  for (const { id, montoComida } of vencidos) {
    const compensacionCentavos = aplicarPorcentaje(aCentavos(montoComida), compensacionPorcentaje * 100);
    const pedido = await prisma.$transaction(async (tx) => {
      const { count } = await tx.pedido.updateMany({ where: { id, ...SIN_TOMAR }, data: { estado: "CANCELADO", motivoCancelacion: MOTIVO_SIN_REPARTIDOR, compensacion: aPesos(compensacionCentavos) } });
      if (count === 0) return null;
      await regresarExistencias(tx, id);
      await auditar(tx, { entidad: "Pedido", entidadId: id, accion: "CANCELADO", valorNuevo: { motivo: MOTIVO_SIN_REPARTIDOR, compensacionCentavos }, usuario: "sistema" });
      return tx.pedido.findUnique({ where: { id }, include: INCLUIR_NOMBRE });
    });
    if (!pedido) continue;
    if (pagos && pedido.metodoPago === "TARJETA") await pagos.reembolsarPedido(id);
    sinTomar.push(pedido);
  }
  return sinTomar;
}

/** El cliente puede cancelarlo en el mismo momento: la condición va en la escritura. */
async function ofrecerProgramados(prisma, ahora) {
  const where = { ...APARTADO, programadoPara: { lte: limiteParaOfrecer(ahora) } };
  const ofrecidos = [];
  for (const { id } of await prisma.pedido.findMany({ where, select: { id: true }, orderBy: { id: "asc" } })) {
    const { count } = await prisma.pedido.updateMany({ where: { id, ...where }, data: { ofrecidoEn: ahora } });
    if (count > 0) ofrecidos.push(await prisma.pedido.findUnique({ where: { id }, include: INCLUIR_NOMBRE }));
  }
  return ofrecidos;
}

async function marcarSinRepartidor(prisma, ahora) {
  const limite = hace(ahora, MINUTOS_AVISO_REPARTIDOR);
  const esperando = await prisma.pedido.findMany({
    where: {
      ...SIN_TOMAR,
      avisoRepartidorEn: null,
      creadoEn: { gt: new Date(ahora.getTime() - UN_DIA_MS) }, // los que se quedaron olvidados otro día ya no se anuncian
      AND: [soltadoAntesDe(limite), ofrecidoAntesDe(limite), { OR: [{ aceptadoEn: { lte: limite } }, { aceptadoEn: null, creadoEn: { lte: limite } }] }],
    },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  const porAvisar = [];
  for (const { id } of esperando) {
    const { count } = await prisma.pedido.updateMany({ where: { id, ...SIN_TOMAR, avisoRepartidorEn: null }, data: { avisoRepartidorEn: ahora } });
    if (count > 0) porAvisar.push(await prisma.pedido.findUnique({ where: { id }, include: INCLUIR_NOMBRE }));
  }
  return porAvisar;
}

/**
 * @returns {{ rechazados: pedido[], cerrados: number[], cancelados: pedido[], sinTomar: pedido[], ofrecidos: pedido[], porAvisar: pedido[], atorados: pedido[] }}
 *   cerrados: ids de negocios. sinTomar: cancelados porque nadie los tomó. ofrecidos: programados que ya se pueden tomar.
 *   porAvisar: siguen esperando repartidor. atorados: un repartidor los lleva y no avanzan
 */
async function vencerPedidos(prisma, ahora, { pagos = null, reparto = crearReparto(prisma) } = {}) {
  const parametros = await cargarParametros(prisma, ahora);
  const { rechazados, cerrados } = await vencerSinRespuesta(prisma, ahora, parametros, pagos);
  const cancelados = await vencerSinPago(prisma, ahora);
  await reparto.soltarSinConfirmar(ahora);
  const sinTomar = await cancelarSinRepartidor(prisma, ahora, parametros, pagos);
  const ofrecidos = await ofrecerProgramados(prisma, ahora);
  const porAvisar = await marcarSinRepartidor(prisma, ahora);
  const atorados = await marcarAtorados(prisma, ahora, parametros);
  return { rechazados, cerrados, cancelados, sinTomar, ofrecidos, porAvisar, atorados };
}

const textoCompensacion = ({ compensacion }) => (aCentavos(compensacion) > 0 ? `. Te abonamos $${aPesos(aCentavos(compensacion))} en tu corte` : "");

/** Avisos de lo que hizo vencerPedidos. Los textos salen en la pantalla bloqueada: sin datos personales. */
async function avisarVencidos(prisma, { rechazados, cerrados, cancelados, sinTomar, ofrecidos, porAvisar, atorados }, { ahora, tiempoReal = null, enviarAviso = null, reparto = crearReparto(prisma, { tiempoReal, enviarAviso }) }) {
  for (const p of [...rechazados, ...cancelados, ...porAvisar, ...atorados]) tiempoReal?.avisarPedido(p);
  for (const p of [...sinTomar, ...ofrecidos]) tiempoReal?.avisarPedido(p, { disponibles: true });
  await reparto.asignar(ahora); // también los que siguen en la lista: quizá alguien se desocupó
  if (!enviarAviso) return;

  const cuenta = (dueno, destino, titulo, texto) => avisarCuenta(prisma, enviarAviso, dueno, { titulo, texto, ...destino }, { ahora });
  await Promise.all([
    ...rechazados.map((p) => cuenta({ clienteId: p.clienteId }, pedidoCliente(p.id), "Tu pedido no se confirmó", MOTIVO_SIN_RESPUESTA)),
    ...cerrados.map((restauranteId) =>
      cuenta({ restauranteId }, TIENDA, "Cerramos tu negocio en la app", "No respondiste tus últimos pedidos. Ábrelo en Tienda cuando puedas atender")
    ),
    ...sinTomar.flatMap((p) => [
      avisarCliente(prisma, enviarAviso, p, "CANCELADO", { ahora }),
      cuenta({ restauranteId: p.restauranteId }, pedidoNegocio(p.id), `Se canceló el pedido ${p.id}`, `${MOTIVO_SIN_REPARTIDOR}. Ya no lo prepares${textoCompensacion(p)}`),
    ]),
    ...atorados.map((p) =>
      cuenta({ repartidorId: p.repartidorId }, pedidoRepartidor(p.id), `¿Cómo vas con el pedido ${p.id}?`, p.estado === "ASIGNADO" ? "Aparece sin recoger. Márcalo si ya lo tienes, o suéltalo si no puedes ir" : "Aparece sin entregar. Márcalo si ya lo entregaste")
    ),
    ...ofrecidos.map((p) => reparto.ofrecer({ pedido: p, negocio: p.restaurante.nombre, ahora })),
    ...porAvisar.flatMap((p) => [
      reparto.ofrecer({ pedido: p, negocio: p.restaurante.nombre, ahora, titulo: "Pedido sin repartidor" }),
      avisarCliente(prisma, enviarAviso, p, "SIN_REPARTIDOR", { ahora }),
      cuenta({ restauranteId: p.restauranteId }, pedidoNegocio(p.id), `El pedido ${p.id} no tiene repartidor`, "Seguimos buscando. Si puedes, espera para prepararlo"),
    ]),
  ]);
}

function iniciarVencimientos(prisma, { pagos = null, tiempoReal = null, enviarAviso = null } = {}) {
  const reparto = crearReparto(prisma, { tiempoReal, enviarAviso });
  const ciclo = async () => {
    try {
      const ahora = new Date();
      await avisarVencidos(prisma, await vencerPedidos(prisma, ahora, { pagos, reparto }), { ahora, tiempoReal, enviarAviso, reparto });
    } catch (e) {
      console.error(`Vencimientos: ${e.name}${e.code ? ` ${e.code}` : ""}`);
    }
  };
  setInterval(ciclo, CADA_MS).unref();
  const bonos = () => abonarBonos(prisma, new Date(), { enviarAviso }).catch((e) => console.error(`Bonos: ${e.name}${e.code ? ` ${e.code}` : ""}`));
  setInterval(bonos, CADA_MS).unref();

  // Reembolsos que fallaron en su momento, o que no se intentaron porque el servidor se reinició.
  if (!pagos) return;
  const reembolsos = () => pagos.reintentarReembolsos().catch((e) => console.error(`Reembolsos: ${e.name}${e.code ? ` ${e.code}` : ""}`));
  reembolsos();
  setInterval(reembolsos, REEMBOLSOS_CADA_MS).unref();
}

module.exports = {
  vencerPedidos, avisarVencidos, iniciarVencimientos,
  MINUTOS_PAGO, MOTIVO_SIN_RESPUESTA, MOTIVO_SIN_PAGO, MOTIVO_SIN_REPARTIDOR,
};
