// Facturas que pidieron los negocios. El administrador las hace en otro sistema y sube aquí el PDF y el XML.

const { FACTURAS } = require("../../avisos/destinos");
const { ErrorEntrada, leerUuid } = require("../../entrada");
const { CAMPOS_FACTURA, leerArchivos, presentarFactura } = require("../../facturas");
const { cifrar } = require("../../fotos");
const { auditar } = require("./comun");

const MAX_LISTAS = 50;

function registrarFacturas(router, prisma, { ahora, enviarAviso, avisarCuenta }) {
  const select = { ...CAMPOS_FACTURA, restaurante: { select: { id: true, nombre: true } } };
  const presentar = (f) => ({ ...presentarFactura(f), restaurante: f.restaurante });

  router.get("/facturas", async (req, res) => {
    const [pendientes, listas] = await Promise.all([
      prisma.factura.findMany({ where: { estado: "SOLICITADA" }, select, orderBy: { solicitadaEn: "asc" } }),
      prisma.factura.findMany({ where: { estado: "LISTA" }, select, orderBy: { listaEn: "desc" }, take: MAX_LISTAS }),
    ]);
    res.set("Cache-Control", "no-store").json({ ok: true, pendientes: pendientes.map(presentar), listas: listas.map(presentar) });
  });

  // Se puede repetir para corregir un archivo equivocado.
  router.post("/facturas/:id", async (req, res) => {
    const id = leerUuid(req.params.id);
    const { pdf, xml } = leerArchivos(req.body);
    const factura = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM facturas WHERE id = ${id}::uuid FOR UPDATE`;
      const previa = await tx.factura.findUnique({ where: { id }, select: { estado: true } });
      if (!previa) throw new ErrorEntrada("Factura no encontrada", 404);
      const data = { estado: "LISTA", listaEn: ahora(), pdf: cifrar({ id, tipo: "FACTURA_PDF" }, pdf), xml: cifrar({ id, tipo: "FACTURA_XML" }, xml) };
      const lista = await tx.factura.update({ where: { id }, data, select });
      await auditar(tx, { entidad: "Factura", entidadId: id, accion: previa.estado === "LISTA" ? "ARCHIVOS REEMPLAZADOS" : "LISTA" });
      return lista;
    });
    res.json({ ok: true, factura: presentar(factura) });
    const aviso = { titulo: "Tu factura está lista", texto: "Descárgala en Pedimo", ...FACTURAS };
    avisarCuenta(prisma, enviarAviso, { restauranteId: factura.restaurante.id }, aviso, { ahora: ahora(), soloDueno: true });
  });
}

module.exports = { registrarFacturas };
