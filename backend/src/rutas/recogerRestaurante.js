// Pedidos que el cliente recoge en el negocio: /api/restaurante/pedidos/:id/listo, /entregar y /no-recogido. Reglas en src/recoger.js.
// /listo también sirve en los envíos: ahí el aviso es para el repartidor.

const { ErrorEntrada, leerId } = require("../entrada");
const { avisarCliente } = require("../avisos/avisarCliente");
const { pedidoRepartidor } = require("../avisos/destinos");
const { entregarEnLocal, esRecoger, marcarListo, reportarNoRecogido } = require("../recoger");

/** El router ya debe tener identificarRestaurante. */
function registrarRecoger(router, prisma, { ahora, tiempoReal, enviarAviso, avisarCuenta, presentar, incluir }) {
  /** @param accion de src/recoger.js. momento: el aviso para el cliente (avisos/avisarCliente.js) */
  async function atender(req, res, accion, momento, extra = {}) {
    const id = leerId(req.params.id, "del pedido");
    const instante = ahora();
    const { repetido, razon } = await prisma.$transaction((tx) => accion(tx, { pedidoId: id, restauranteId: req.restaurante.id, usuario: req.usuario, ahora: instante, ...extra }));
    const pedido = await prisma.pedido.findUnique({ where: { id }, include: incluir });
    if (razon) {
      const { intentosClave, claveBloqueada } = pedido;
      res.status(409).json({ ok: false, error: `No se entregó: ${razon}`, intentosClave, claveBloqueada });
    } else res.json({ ok: true, repetido, pedido: presentar(pedido, req) });
    if (repetido) return;
    if (!esRecoger(pedido)) {
      // Sin repartidor todavía, lo ven en la lista de disponibles.
      tiempoReal.avisarPedido(pedido, { disponibles: pedido.repartidorId === null });
      if (pedido.repartidorId !== null) {
        const aviso = { titulo: `El pedido ${id} ya está listo`, texto: `Pasa por él a ${req.restaurante.nombre}`, ...pedidoRepartidor(id) };
        avisarCuenta(prisma, enviarAviso, { repartidorId: pedido.repartidorId }, aviso, { ahora: instante });
      }
      return;
    }
    tiempoReal.avisarPedido(pedido);
    if (!razon) avisarCliente(prisma, enviarAviso, pedido, momento, { ahora: instante, avisarCuenta });
  }

  router.post("/pedidos/:id/listo", (req, res) => atender(req, res, marcarListo, "LISTO"));

  router.post("/pedidos/:id/entregar", (req, res) => {
    const claveEntrega = req.body?.claveEntrega;
    if (typeof claveEntrega !== "string" || !/^\d{4}$/.test(claveEntrega.trim())) throw new ErrorEntrada("Escribe los 4 dígitos de la clave del cliente");
    return atender(req, res, entregarEnLocal, "ENTREGADO", { claveEntrega, edadConfirmada: req.body.edadConfirmada === true });
  });

  router.post("/pedidos/:id/no-recogido", (req, res) => atender(req, res, reportarNoRecogido, "CANCELADO", { menor: req.body?.menor === true }));
}

module.exports = { registrarRecoger };
