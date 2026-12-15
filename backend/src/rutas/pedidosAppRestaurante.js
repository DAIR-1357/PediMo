// Pedidos de la app del cliente vistos por el negocio: aceptar (con tiempo de preparación) o rechazar.
// Al aceptar, el pedido pasa a PENDIENTE y desde ahí es igual a uno registrado por el negocio,
// salvo el que el cliente recoge en el negocio (rutas/recogerRestaurante.js).

const { ErrorEntrada, leerId, leerTexto } = require("../entrada");
const { pedidoCliente } = require("../avisos/destinos");
const { aPesos } = require("../calculos/dinero");
const { montosPedido } = require("../calculos/montosPedido");
const { regresarExistencias } = require("../existencias");
const { leerQuitar, quitarAgotados } = require("../quitarAgotados");
const { esRecoger } = require("../recoger");
const { datosAlAceptar, estaApartado, textoHora } = require("../programados");

const MINUTOS_PERMITIDOS = [5, 10, 15, 20, 30, 45, 60];
/** El que pone el vencimiento automático (src/vencimientos.js). */
const MOTIVO_SIN_RESPUESTA = "El negocio no respondió a tiempo";

/**
 * Pasa un pedido POR_CONFIRMAR a RECHAZADO. La usan el negocio y el vencimiento automático (src/limpieza.js).
 * @returns el pedido rechazado, o null si ya no estaba POR_CONFIRMAR
 */
async function rechazarPedidoApp(tx, { pedidoId, restauranteId, motivo, usuario }) {
  const where = { id: pedidoId, estado: "POR_CONFIRMAR", ...(restauranteId ? { restauranteId } : {}) };
  const { count } = await tx.pedido.updateMany({ where, data: { estado: "RECHAZADO", motivoRechazo: motivo } });
  if (count === 0) return null;
  await regresarExistencias(tx, pedidoId);
  await tx.auditoria.create({
    data: { entidad: "Pedido", entidadId: String(pedidoId), accion: "RECHAZADO", valorNuevo: { motivo }, usuario },
  });
  return tx.pedido.findUnique({ where: { id: pedidoId } });
}

/** El router ya debe tener identificarRestaurante. */
function registrarPedidosApp(router, prisma, { ahora, reparto, tiempoReal, enviarAviso, pagos, avisarCuenta, presentar, incluir }) {
  const avisarCliente = (pedido, texto) =>
    avisarCuenta(prisma, enviarAviso, { clienteId: pedido.clienteId }, { titulo: `Tu pedido de ${pedido.restaurante?.nombre ?? "Pedimo"}`, texto, ...pedidoCliente(pedido.id) }, { ahora: ahora() });

  // minutos: en cuánto estará listo. Uno programado no los usa: debe estar listo para su hora.
  // quitar: los renglones agotados, si el cliente permitió mandar lo demás (src/quitarAgotados.js).
  router.post("/pedidos/:id/aceptar", async (req, res) => {
    const pedidoId = leerId(req.params.id, "del pedido");
    const minutos = req.body?.minutos;
    const quitar = leerQuitar(req.body?.quitar);
    const restauranteId = req.restaurante.id;
    const instante = ahora();
    const previo = await prisma.pedido.findFirst({ where: { id: pedidoId, restauranteId }, select: { programadoPara: true } });
    const programadoPara = previo?.programadoPara ?? null;
    if (programadoPara === null && !MINUTOS_PERMITIDOS.includes(minutos)) throw new ErrorEntrada(`minutos debe ser uno de ${MINUTOS_PERMITIDOS.join(", ")}`);
    const pedido = await prisma.$transaction(async (tx) => {
      const { count } = await tx.pedido.updateMany({
        where: { id: pedidoId, restauranteId, estado: "POR_CONFIRMAR" },
        data: { estado: "PENDIENTE", aceptadoEn: instante, ...(programadoPara ? datosAlAceptar(programadoPara, instante) : { listoEstimado: new Date(instante.getTime() + minutos * 60_000) }) },
      });
      if (count === 0) {
        const existe = await tx.pedido.findFirst({ where: { id: pedidoId, restauranteId }, select: { estado: true } });
        if (!existe) throw new ErrorEntrada("Pedido no encontrado", 404);
        throw new ErrorEntrada("Este pedido ya no está por aceptar", 409);
      }
      await tx.auditoria.create({
        data: { entidad: "Pedido", entidadId: String(pedidoId), accion: "ACEPTADO", valorNuevo: programadoPara ? { programadoPara } : { minutos }, usuario: req.usuario },
      });
      if (quitar.length > 0) await quitarAgotados(tx, { pedidoId, ids: quitar, usuario: req.usuario });
      return tx.pedido.findUnique({ where: { id: pedidoId }, include: { ...incluir, restaurante: { select: { nombre: true } } } });
    });
    if (pagos && pedido.quitados?.aTarjetaCentavos > 0) await pagos.devolverQuitado(pedidoId);
    res.json({ ok: true, pedido: presentar(pedido, req) });
    // El apartado se ofrece después (src/vencimientos.js). El que recoge el cliente, nunca.
    const ofrecido = !estaApartado(pedido) && !esRecoger(pedido);
    tiempoReal.avisarPedido(pedido, { disponibles: ofrecido });
    if (ofrecido) reparto.ofrecer({ pedido, negocio: req.restaurante.nombre, ahora: instante });
    const cuando = programadoPara ? `El negocio aceptó tu pedido para las ${textoHora(programadoPara)}` : `El negocio aceptó tu pedido. Estará listo en unos ${minutos} minutos`;
    avisarCliente(pedido, pedido.quitados ? `${cuando}. Se agotó ${pedido.quitados.productos.map((p) => p.nombre).join(", ")}: ahora son $${aPesos(montosPedido(pedido).totalClienteCentavos)}` : cuando);
  });

  router.post("/pedidos/:id/rechazar", async (req, res) => {
    const pedidoId = leerId(req.params.id, "del pedido");
    const motivo = leerTexto(req.body?.motivo, "el motivo", 200);
    const restauranteId = req.restaurante.id;
    const pedido = await prisma.$transaction(async (tx) => {
      const rechazado = await rechazarPedidoApp(tx, { pedidoId, restauranteId, motivo, usuario: req.usuario });
      if (!rechazado) {
        const existe = await tx.pedido.findFirst({ where: { id: pedidoId, restauranteId }, select: { id: true } });
        throw existe ? new ErrorEntrada("Este pedido ya no está por aceptar", 409) : new ErrorEntrada("Pedido no encontrado", 404);
      }
      return tx.pedido.findUnique({ where: { id: pedidoId }, include: { ...incluir, restaurante: { select: { nombre: true } } } });
    });
    if (pagos && pedido.metodoPago === "TARJETA") await pagos.reembolsarPedido(pedido.id);
    res.json({ ok: true, pedido: presentar(pedido, req) });
    tiempoReal.avisarPedido(pedido);
    avisarCliente(pedido, `El negocio no pudo aceptar tu pedido: ${motivo}`);
  });
}

module.exports = { registrarPedidosApp, rechazarPedidoApp, MINUTOS_PERMITIDOS, MOTIVO_SIN_RESPUESTA };
