// Asignar un pedido a un repartidor, porque lo tomó él o en automático (src/repartir.js): las mismas reglas para los dos.

const { aPesos } = require("./calculos/dinero");
const { puedeTomarPorDeuda } = require("./calculos/deuda");
const { capitalRequerido, leerCapital } = require("./capitalRepartidor");
const { generarCodigoRecogida, sinSecretos } = require("./claveEntrega");
const { leerDeuda } = require("./deudaRepartidor");
const { motivoSinPermiso } = require("./documentos");
const { MAX_PEDIDOS_ACTIVOS } = require("./limites");
const { encolarMensaje } = require("./mensajes/cola");
const { esPropio, leerTelefonos } = require("./pedidoPropio");
const { YA_OFRECIDO } = require("./programados");

/** Los que están en la lista de los repartidores. */
const POR_TOMAR = Object.freeze({ estado: "PENDIENTE", repartidorId: null, tipoEntrega: "ENVIO", ...YA_OFRECIDO });

const ERROR_NO_DISPONIBLE = "Actívate como disponible para ver y tomar pedidos";
const estaDisponible = ({ disponibleHasta }, ahora) => disponibleHasta !== null && disponibleHasta > ahora;

const rechazo = (status, error) => ({ status, error });

/** Avisa por WhatsApp al cliente de un pedido del negocio quién va. */
async function encolarRepartidor(tx, pedido, mensajes, ahora) {
  if (mensajes.modo !== "apagado" && pedido.tokenCliente !== null) await encolarMensaje(tx, pedido.id, "REPARTIDOR", ahora);
}

/**
 * Llamar dentro de una transacción. Bloquea la fila del repartidor para que el límite de 2 no se rebase con tomas simultáneas
 * y para leer su disponibilidad, su capital y su deuda al momento.
 * @param confirmarAntesDe solo en automático: exige que siga con el modo encendido y sin pedidos. Al cliente se le avisa hasta que confirme
 * @returns { status, error } si no se puede, o { pedido }
 */
async function tomarPedido(tx, { pedidoId, repartidorId, ahora, mensajes, include, confirmarAntesDe = null }) {
  const automatico = confirmarAntesDe !== null;
  const [repartidor] = await tx.$queryRaw`
    SELECT "disponibleHasta", "aceptaAutomatico", "perfilPendiente", estado::text AS estado, "tipoVehiculo"::text AS "tipoVehiculo", "licenciaVence", "seguroVence", "selfieRechazada" FROM repartidores WHERE id = ${repartidorId} FOR UPDATE`;
  if (!estaDisponible(repartidor, ahora)) return rechazo(403, ERROR_NO_DISPONIBLE);
  if (automatico && (!repartidor.aceptaAutomatico || repartidor.perfilPendiente || repartidor.estado !== "ACTIVO")) return rechazo(409, "No acepta en automático");

  const sinPermiso = motivoSinPermiso(repartidor, ahora);
  if (sinPermiso) return rechazo(409, sinPermiso);

  const { activos, capitalCentavos } = await leerCapital(tx, repartidorId);
  if (activos >= (automatico ? 1 : MAX_PEDIDOS_ACTIVOS)) return rechazo(409, `Ya tienes ${activos} pedidos activos`);

  const anterior = await tx.pedido.findUnique({ where: { id: pedidoId } });
  if (!anterior) return rechazo(404, "Pedido no encontrado");
  if (anterior.estado === "PENDIENTE") {
    if (esPropio(anterior, await leerTelefonos(tx, repartidorId))) return rechazo(409, "No puedes llevar un pedido tuyo");
    if (capitalRequerido(anterior) > capitalCentavos) {
      return rechazo(409, `No te alcanza tu capital: te quedan $${aPesos(capitalCentavos)} y los productos cuestan $${aPesos(capitalRequerido(anterior))}`);
    }
    const deuda = anterior.metodoPago === "TARJETA" ? null : await leerDeuda(tx, repartidorId, ahora);
    if (deuda !== null && !puedeTomarPorDeuda(anterior, deuda)) {
      return rechazo(409, `Debes $${aPesos(deuda.pendienteCentavos)} a Pedimo y el límite es $${aPesos(deuda.topeCentavos)}. Paga en Tu dinero para tomar pedidos en efectivo`);
    }
  }

  const { count } = await tx.pedido.updateMany({
    where: { id: pedidoId, ...POR_TOMAR },
    data: { estado: "ASIGNADO", repartidorId, codigoRecogida: generarCodigoRecogida(), confirmarAntesDe, asignadoEn: ahora, atoradoEn: null },
  });
  if (count === 0) return rechazo(409, "El pedido ya no está disponible");
  await tx.repartidor.update({ where: { id: repartidorId }, data: { ultimaAsignacionEn: ahora } });

  const pedido = await tx.pedido.findUnique({ where: { id: pedidoId }, include });
  await tx.auditoria.create({
    data: {
      entidad: "Pedido",
      entidadId: String(pedidoId),
      accion: `CAMBIO_ESTADO PENDIENTE → ASIGNADO${automatico ? " (automático)" : ""}`,
      valorAnterior: sinSecretos(anterior),
      valorNuevo: sinSecretos({ ...pedido, restaurante: undefined }),
      usuario: automatico ? "sistema" : `repartidor:${repartidorId}`,
    },
  });
  if (!automatico) await encolarRepartidor(tx, pedido, mensajes, ahora);
  return { pedido };
}

module.exports = { encolarRepartidor, ERROR_NO_DISPONIBLE, estaDisponible, POR_TOMAR, tomarPedido };
