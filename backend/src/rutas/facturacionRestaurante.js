// El dueño guarda sus datos fiscales y pide la factura de la comisión de un corte: /api/restaurante/facturacion.

const crypto = require("node:crypto");
const { aPesos } = require("../calculos/dinero");
const { ErrorEntrada, fechaISO, leerDia } = require("../entrada");
const { CAMPOS_FACTURA, REGIMENES, leerDatosFiscales, montoFacturable, presentarFactura } = require("../facturas");
const { auditar, bloquearRestaurante } = require("./admin/comun");

const SELECCION_DATOS = { rfc: true, razonSocial: true, regimen: true, codigoPostal: true };
const CORTES_RECIENTES = 12;

function registrarFacturacion(router, prisma, { ahora }) {
  router.get("/facturacion", async (req, res) => {
    const restauranteId = req.restaurante.id;
    const [datos, facturas, cortes] = await Promise.all([
      prisma.datosFiscales.findUnique({ where: { restauranteId }, select: SELECCION_DATOS }),
      prisma.factura.findMany({ where: { restauranteId }, select: CAMPOS_FACTURA, orderBy: { solicitadaEn: "desc" } }),
      prisma.corte.findMany({ where: { restauranteId }, orderBy: { periodoInicio: "desc" }, take: CORTES_RECIENTES, include: { factura: { select: { id: true } } } }),
    ]);
    res.set("Cache-Control", "no-store").json({
      ok: true,
      datos,
      regimenes: Object.entries(REGIMENES).map(([clave, nombre]) => ({ clave, nombre })),
      facturas: facturas.map(presentarFactura),
      porFacturar: cortes
        .filter((c) => c.factura === null && montoFacturable(c) > 0)
        .map((c) => ({ semana: fechaISO(c.periodoInicio), semanaFin: fechaISO(c.periodoFin), montoCentavos: montoFacturable(c) })),
    });
  });

  router.put("/facturacion/datos", async (req, res) => {
    const restauranteId = req.restaurante.id;
    const datos = leerDatosFiscales(req.body);
    const fila = { ...datos, actualizadoEn: ahora() };
    await prisma.$transaction(async (tx) => {
      await tx.datosFiscales.upsert({ where: { restauranteId }, create: { restauranteId, ...fila }, update: fila });
      // Sin el RFC: Auditoría no se borra, y el de una persona es un dato personal.
      await auditar(tx, { entidad: "Restaurante", entidadId: restauranteId, accion: "DATOS FISCALES", usuario: req.usuario });
    });
    res.json({ ok: true, datos });
  });

  // Repetir la petición devuelve la misma factura (200) sin crear otra (201).
  router.post("/facturacion/solicitudes", async (req, res) => {
    const restauranteId = req.restaurante.id;
    const periodoInicio = leerDia(req.body?.semana);
    const { factura, repetida } = await prisma.$transaction(async (tx) => {
      await bloquearRestaurante(tx, restauranteId);
      const corte = await tx.corte.findUnique({ where: { restauranteId_periodoInicio: { restauranteId, periodoInicio } }, include: { factura: { select: CAMPOS_FACTURA } } });
      if (!corte) throw new ErrorEntrada("Esa semana todavía no tiene corte", 409);
      if (corte.factura) return { factura: corte.factura, repetida: true };
      const montoCentavos = montoFacturable(corte);
      if (montoCentavos === 0) throw new ErrorEntrada("En ese corte no pagaste comisión: no hay nada que facturar", 409);
      const datos = await tx.datosFiscales.findUnique({ where: { restauranteId }, select: SELECCION_DATOS });
      if (!datos) throw new ErrorEntrada("Primero guarda tus datos fiscales", 409);
      const creada = await tx.factura.create({
        data: { id: crypto.randomUUID(), restauranteId, corteId: corte.id, monto: aPesos(montoCentavos), iva: corte.iva, ...datos, solicitadaEn: ahora() },
        select: CAMPOS_FACTURA,
      });
      await auditar(tx, { entidad: "Factura", entidadId: creada.id, accion: "SOLICITADA", valorNuevo: { corteId: corte.id, montoCentavos }, usuario: req.usuario });
      return { factura: creada, repetida: false };
    });
    res.status(repetida ? 200 : 201).json({ ok: true, factura: presentarFactura(factura) });
  });
}

module.exports = { registrarFacturacion };
