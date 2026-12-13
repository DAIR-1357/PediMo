// Página del cliente, sin cuenta: /api/cliente/...
// El token del enlace es el único permiso. No muestra teléfono ni dirección: el enlace se puede reenviar.
// Por lo mismo, nunca coordenadas: del repartidor solo dice si ya casi llega.

const express = require("express");
const { ErrorEntrada } = require("../entrada");
const { ESTADOS_EN_CURSO } = require("../claveEntrega");
const { montosPedido } = require("../calculos/montosPedido");
const { ubicacionRepartidor } = require("./pedidosCliente");

const FORMATO_TOKEN = /^[\w-]{43}$/;
const DURACION_AL_TERMINAR_MS = 24 * 60 * 60 * 1000;

function crearRutasCliente(prisma, { ahora, tiempoReal, ubicaciones }) {
  const router = express.Router();

  /** Devuelve el pedido del enlace y si sigue en curso. Lanza un 404 si el enlace ya no sirve. */
  async function abrirEnlace(token) {
    const p =
      FORMATO_TOKEN.test(token) &&
      (await prisma.pedido.findUnique({
        where: { tokenCliente: token },
        include: {
          restaurante: { select: { nombre: true } },
          repartidor: { select: { nombre: true } },
          productos: { include: { producto: { select: { nombre: true } } }, orderBy: { id: "asc" } },
        },
      }));
    if (!p) throw new ErrorEntrada("Este enlace ya no sirve", 404);
    const enCurso = ESTADOS_EN_CURSO.includes(p.estado);
    // El corte modifica el pedido días después: sin revisar corteId, el enlace volvería a abrir.
    const reciente = p.corteId === null && ahora() - p.actualizadoEn < DURACION_AL_TERMINAR_MS;
    if (!enCurso && !reciente) throw new ErrorEntrada("Este enlace ya no sirve", 404);

    return { p, enCurso };
  }

  router.get("/pedidos/:token/eventos", async (req, res) => {
    const { p } = await abrirEnlace(req.params.token);
    tiempoReal.conectar(res, [`pedido:${p.id}`]);
  });

  router.get("/pedidos/:token", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const { p, enCurso } = await abrirEnlace(req.params.token);
    const { montoComidaCentavos, tarifaClienteCentavos, totalCobrarCentavos } = montosPedido(p);
    res.json({
      ok: true,
      pedido: {
        id: p.id,
        estado: p.estado,
        negocio: p.restaurante.nombre,
        repartidor: p.repartidor?.nombre ?? null,
        pagadoAnticipado: p.pagadoAnticipado,
        aceptadoEn: p.aceptadoEn?.toISOString() ?? null,
        listoEstimado: p.listoEstimado?.toISOString() ?? null,
        porLlegar: ubicacionRepartidor(ubicaciones, p)?.porLlegar ?? null,
        esperaHasta: (p.estado === "RECOGIDO" && p.esperaHasta?.toISOString()) || null,
        montoComidaCentavos,
        tarifaClienteCentavos,
        totalCobrarCentavos,
        productos: p.productos.map((x) => ({ productoId: x.productoId, nombre: x.producto.nombre, cantidad: x.cantidad })),
        ...(enCurso ? { claveEntrega: p.claveEntrega } : {}),
      },
    });
  });

  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasCliente };
