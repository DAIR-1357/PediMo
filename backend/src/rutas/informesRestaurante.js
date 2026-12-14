// Información para el negocio: análisis de la semana, opiniones de sus clientes y archivos para bajar o imprimir.

const { comandaHtml, ANCHOS } = require("../archivos/comandaHtml");
const { cortePdf } = require("../archivos/cortePdf");
const { pedidosCsv } = require("../archivos/pedidosCsv");
const { analizarSemana } = require("../calculos/analisis");
const { negocioCobra } = require("../calculos/cancelacion");
const { aCentavos } = require("../calculos/dinero");
const { opinionesDelNegocio } = require("../calificaciones");
const { consultarCorte } = require("../cortes");
const { CAMPOS_COBRO, montosCobrados } = require("../desistir");
const { ErrorEntrada, ID_MAXIMO, fechaISO, leerDia, leerUuid } = require("../entrada");
const { descifrar } = require("../fotos");
const { momentoMexico } = require("../horario");
const { esLunes, sumarDias } = require("../semana");
const { MOTIVO_SIN_RESPUESTA } = require("./pedidosAppRestaurante");

const MAX_DIAS = 92; // un trimestre

const CAMPOS_ANALISIS = {
  dia: true, estado: true, montoComida: true, motivoRechazo: true, creadoEn: true, programadoPara: true,
  productos: { select: { cantidad: true, precioUnitario: true, producto: { select: { nombre: true } } } },
};
const paraAnalisis = (p) => ({
  estado: p.estado,
  montoComidaCentavos: aCentavos(p.montoComida),
  hora: Math.floor(momentoMexico(p.programadoPara ?? p.creadoEn).minuto / 60),
  sinRespuesta: p.motivoRechazo === MOTIVO_SIN_RESPUESTA,
  productos: p.productos.map((x) => ({ nombre: x.producto.nombre, cantidad: x.cantidad, precioCentavos: aCentavos(x.precioUnitario) })),
});

function leerSemana(texto) {
  const lunes = leerDia(texto);
  if (!esLunes(lunes)) throw new ErrorEntrada("semana debe ser la fecha de un lunes");
  return lunes;
}

function registrarInformes(router, prisma, { ahora, descargas, presentar, incluir }) {
  // La semana y la anterior, para comparar.
  router.get("/analisis", async (req, res) => {
    const lunes = leerSemana(req.query.semana);
    const pedidos = await prisma.pedido.findMany({
      where: { restauranteId: req.restaurante.id, dia: { gte: sumarDias(lunes, -7), lte: sumarDias(lunes, 6) }, estado: { in: ["ENTREGADO", "RECHAZADO"] } },
      select: CAMPOS_ANALISIS,
    });
    const de = (filtro) => analizarSemana(pedidos.filter(filtro).map(paraAnalisis));
    res.json({ ok: true, semana: fechaISO(lunes), actual: de((p) => p.dia >= lunes), anterior: de((p) => p.dia < lunes) });
  });

  router.get("/opiniones", async (req, res) => {
    res.json({ ok: true, ...(await opinionesDelNegocio(prisma, req.restaurante.id)) });
  });

  /** Cada uno recibe la petición y devuelve el archivo para src/descargas.js. */
  const ARCHIVOS = {
    async PEDIDOS({ restaurante, body }) {
      const desde = leerDia(body.desde);
      const hasta = leerDia(body.hasta);
      if (hasta < desde) throw new ErrorEntrada("La fecha final debe ser igual o posterior a la inicial");
      if (hasta >= sumarDias(desde, MAX_DIAS)) throw new ErrorEntrada(`Elige un periodo de hasta ${MAX_DIAS} días`);
      const pedidos = await prisma.pedido.findMany({
        // Con el pago a medias todavía no es un pedido para el negocio.
        where: { restauranteId: restaurante.id, dia: { gte: desde, lte: hasta }, estado: { not: "PAGO_PENDIENTE" } },
        select: { ...CAMPOS_COBRO, id: true, dia: true, estado: true, origen: true, tipoEntrega: true, metodoPago: true, pagadoAnticipado: true, porResolver: true },
        orderBy: [{ dia: "asc" }, { id: "asc" }],
      });
      if (pedidos.length === 0) throw new ErrorEntrada("No hay pedidos en esas fechas", 404);
      return { nombre: `pedidos-${body.desde}-a-${body.hasta}.csv`, tipo: "text/csv; charset=utf-8", contenido: pedidosCsv(pedidos) };
    },

    async CORTE({ restaurante, body }) {
      const { corte, datos } = await consultarCorte(prisma, restaurante.id, leerSemana(body.semana));
      if (!corte) throw new ErrorEntrada("Esa semana todavía no tiene corte", 409);
      const pedidos = corte.pedidos
        .filter(negocioCobra) // los compensados van en su propio renglón
        .toSorted((a, b) => a.dia - b.dia || a.id - b.id)
        .map((p) => ({ id: p.id, dia: fechaISO(p.dia), ...montosCobrados(p) }));
      return { nombre: `corte-${body.semana}.pdf`, tipo: "application/pdf", contenido: await cortePdf({ negocio: restaurante, corte: datos, pedidos, emitido: ahora() }) };
    },

    async COMANDA(req) {
      const { pedidoId, ancho } = req.body;
      if (!Number.isInteger(pedidoId) || pedidoId <= 0 || pedidoId > ID_MAXIMO) throw new ErrorEntrada("pedidoId debe ser un entero positivo");
      if (!ANCHOS.includes(ancho)) throw new ErrorEntrada(`El ancho del papel debe ser ${ANCHOS.join(" u ")} mm`);
      const pedido = await prisma.pedido.findFirst({ where: { id: pedidoId, restauranteId: req.restaurante.id }, include: incluir });
      if (!pedido) throw new ErrorEntrada("Pedido no encontrado", 404);
      return comandaHtml({ negocio: req.restaurante, pedido: presentar(pedido, req), ancho });
    },

    async FACTURA({ restaurante, body }) {
      const { facturaId, formato } = body;
      if (formato !== "PDF" && formato !== "XML") throw new ErrorEntrada("formato debe ser PDF o XML");
      const factura = await prisma.factura.findFirst({ where: { id: leerUuid(facturaId), restauranteId: restaurante.id }, include: { corte: true } });
      if (!factura) throw new ErrorEntrada("Factura no encontrada", 404);
      if (factura.estado !== "LISTA") throw new ErrorEntrada("Tu factura todavía no está lista", 409);
      const esPdf = formato === "PDF";
      return {
        nombre: `factura-${fechaISO(factura.corte.periodoInicio)}.${esPdf ? "pdf" : "xml"}`,
        tipo: esPdf ? "application/pdf" : "application/xml; charset=utf-8",
        contenido: descifrar({ id: factura.id, tipo: `FACTURA_${formato}`, contenido: esPdf ? factura.pdf : factura.xml }),
      };
    },
  };

  router.post("/descargas", async (req, res) => {
    const tipo = req.body?.tipo;
    if (typeof tipo !== "string" || !Object.hasOwn(ARCHIVOS, tipo)) throw new ErrorEntrada(`tipo debe ser ${Object.keys(ARCHIVOS).join(", ")}`);
    const ruta = descargas.guardar(await ARCHIVOS[tipo](req));
    res.status(201).set("Cache-Control", "no-store").json({ ok: true, ruta });
  });
}

module.exports = { registrarInformes, MAX_DIAS };
