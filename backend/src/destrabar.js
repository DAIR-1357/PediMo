// Pedido que un repartidor tomó y ya no avanza. Se avisa una sola vez (src/vencimientos.js) y el administrador decide:
//   SOLTAR: sin recoger. Regresa a la lista y los plazos empiezan otra vez, como si él lo hubiera soltado.
//   CANCELAR: sin recoger no le cuesta a nadie. Ya recogido y con tarjeta, queda por resolver, como cuando lo cancela el repartidor.
//   ENTREGAR: ya recogido y el cliente confirmó que lo recibió.
// Si después llega del teléfono un cambio que hizo sin señal, se rechaza con la regla de siempre (src/sincronizacion.js).

const { sinSecretos } = require("./claveEntrega");
const { ErrorEntrada } = require("./entrada");
const { regresarExistencias } = require("./existencias");
const { auditar, bloquearRepartidor } = require("./rutas/admin/comun");

const MINUTO_MS = 60_000;
const ACCIONES = Object.freeze({ SOLTAR: ["ASIGNADO"], CANCELAR: ["ASIGNADO", "RECOGIDO"], ENTREGAR: ["RECOGIDO"] });

/** Para un where. Sin recoger cuenta desde que lo tomó o desde que debía estar listo, lo que pase después. */
function condicionAtorado(ahora, { minutosSinRecoger, minutosSinEntregar }) {
  const sinRecoger = new Date(ahora.getTime() - minutosSinRecoger * MINUTO_MS);
  return {
    atoradoEn: null,
    OR: [
      { estado: "ASIGNADO", confirmarAntesDe: null, asignadoEn: { lte: sinRecoger }, OR: [{ listoEstimado: null }, { listoEstimado: { lte: sinRecoger } }] },
      { estado: "RECOGIDO", recogidoEn: { lte: new Date(ahora.getTime() - minutosSinEntregar * MINUTO_MS) } },
    ],
  };
}

/** @returns los que se acaban de atorar, para avisar */
async function marcarAtorados(prisma, ahora, parametros) {
  const where = condicionAtorado(ahora, parametros);
  const atorados = [];
  for (const { id } of await prisma.pedido.findMany({ where, select: { id: true }, orderBy: { id: "asc" } })) {
    const { count } = await prisma.pedido.updateMany({ where: { id, ...where }, data: { atoradoEn: ahora } });
    if (count > 0) atorados.push(await prisma.pedido.findUnique({ where: { id } }));
  }
  return atorados;
}

/** @returns { pedido, repartidorId }: cómo quedó y quién lo llevaba */
async function destrabar(tx, { pedidoId, accion, motivo, ahora }) {
  const previo = await tx.pedido.findUnique({ where: { id: pedidoId }, select: { repartidorId: true } });
  if (!previo) throw new ErrorEntrada("Pedido no encontrado", 404);
  // Primero el repartidor, como al tomar un pedido: cambia lo que lleva y lo que debe.
  if (previo.repartidorId !== null) await bloquearRepartidor(tx, previo.repartidorId);
  await tx.$queryRaw`SELECT id FROM pedidos WHERE id = ${pedidoId} FOR UPDATE`;
  const anterior = await tx.pedido.findUnique({ where: { id: pedidoId } });
  if (anterior.repartidorId !== previo.repartidorId || !ACCIONES[accion].includes(anterior.estado)) {
    throw new ErrorEntrada("El pedido cambió. Actualiza la lista y revisa cómo va", 409);
  }
  const { repartidorId } = anterior;
  const datos = { atoradoEn: null, confirmarAntesDe: null };
  if (accion === "SOLTAR") {
    Object.assign(datos, { estado: "PENDIENTE", repartidorId: null, codigoRecogida: null, asignadoEn: null, soltadoEn: ahora, avisoRepartidorEn: null });
    // El modo automático no se lo vuelve a dar al mismo.
    await tx.cambioSincronizado.create({
      data: { idCambio: `destrabar-${pedidoId}-${repartidorId}-${ahora.getTime()}`, pedidoId, repartidorId, estadoAnterior: "ASIGNADO", estadoNuevo: "PENDIENTE", resultado: "APLICADO", creadoEnCliente: ahora },
    });
  }
  if (accion === "ENTREGAR") Object.assign(datos, { estado: "ENTREGADO", entregadoEn: ahora });
  if (accion === "CANCELAR") {
    Object.assign(datos, { estado: "CANCELADO", motivoCancelacion: motivo, porResolver: anterior.estado === "RECOGIDO" && anterior.metodoPago === "TARJETA" });
  }
  const pedido = await tx.pedido.update({ where: { id: pedidoId }, data: datos });
  if (accion === "CANCELAR" && anterior.estado === "ASIGNADO") await regresarExistencias(tx, pedidoId);
  await auditar(tx, {
    entidad: "Pedido", entidadId: pedidoId, accion: `DESTRABADO ${anterior.estado} → ${pedido.estado}`,
    valorAnterior: sinSecretos(anterior), valorNuevo: { ...sinSecretos(pedido), motivo },
  });
  return { pedido, repartidorId };
}

module.exports = { ACCIONES, condicionAtorado, destrabar, marcarAtorados };
