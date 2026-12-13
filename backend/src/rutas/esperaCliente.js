// El cliente no sale a recibir su pedido: POST /api/repartidor/pedidos/:id/espera.
// Se le avisa y corre un plazo (Parametros.minutosEsperaCliente). Al terminar, el repartidor puede cancelarlo con la
// causa AUSENTE (src/sincronizacion.js). Necesita señal: sin ella no se le podría avisar al cliente.

const { estadoLlegada } = require("../calculos/llegada");
const { cargarParametros } = require("../configuracion");
const { ErrorEntrada, leerId } = require("../entrada");

const MINUTO_MS = 60_000;

/** De los pedidos de la app se sabe el punto: hay que estar ahí. De los que registra el negocio, no. */
function exigirCerca(pedido, punto) {
  if (pedido.destinoLatitud === null) return;
  if (!punto) throw new ErrorEntrada("No tenemos tu ubicación. Permítela en tu teléfono, espera unos segundos e intenta otra vez", 409);
  const { porLlegar } = estadoLlegada(punto, { latitud: Number(pedido.destinoLatitud), longitud: Number(pedido.destinoLongitud) });
  if (!porLlegar) throw new ErrorEntrada("Todavía no estás en la dirección de entrega", 409);
}

/** @param alEsperar (pedido) => void, después de responder */
function registrarEspera(router, prisma, { ahora, ubicaciones, alEsperar }) {
  // Tocarlo otra vez no mueve el plazo.
  router.post("/pedidos/:id/espera", async (req, res) => {
    const id = leerId(req.params.id, "del pedido");
    const repartidorId = req.repartidor.id;
    const momento = ahora();
    const { minutosEsperaCliente } = await cargarParametros(prisma, momento);
    const { nueva, pedido } = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM pedidos WHERE id = ${id} FOR UPDATE`;
      const anterior = await tx.pedido.findFirst({ where: { id, repartidorId } });
      if (!anterior) throw new ErrorEntrada("Pedido no encontrado", 404);
      if (anterior.estado !== "RECOGIDO") throw new ErrorEntrada("Solo se puede mientras llevas el pedido", 409);
      if (anterior.esperaHasta !== null) return { nueva: false, pedido: anterior };
      exigirCerca(anterior, ubicaciones.leer(repartidorId));
      const esperaHasta = new Date(momento.getTime() + minutosEsperaCliente * MINUTO_MS);
      const actual = await tx.pedido.update({ where: { id }, data: { esperaHasta } });
      await tx.auditoria.create({
        data: { entidad: "Pedido", entidadId: String(id), accion: "ESPERA_CLIENTE", valorNuevo: { esperaHasta: esperaHasta.toISOString() }, usuario: `repartidor:${repartidorId}` },
      });
      return { nueva: true, pedido: actual };
    });
    res.json({ ok: true, esperaHasta: pedido.esperaHasta.toISOString() });
    if (nueva) alEsperar(pedido);
  });
}

module.exports = { registrarEspera };
