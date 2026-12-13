// Seguro de accidentes de los repartidores: lo captura el administrador y lo ven ellos mientras esté vigente.

const { fechaISO, leerDia, leerTelefono, leerTexto } = require("./entrada");
const { diaMexico } = require("./semana");
const { auditar, bloquearRecurso } = require("./rutas/admin/comun");

const presentar = (s) => s && { aseguradora: s.aseguradora, poliza: s.poliza, telefono: s.telefono, venceEn: fechaISO(s.venceEn), pasos: s.pasos };
const leer = (cliente) => cliente.informacionSeguro.findUnique({ where: { id: 1 } });

/** GET /api/repartidor/seguro. null sin datos o ya vencido: nadie debe confiar en una póliza que no cubre. */
function registrarSeguro(router, prisma, { ahora }) {
  router.get("/seguro", async (req, res) => {
    const seguro = await leer(prisma);
    res.json({ ok: true, seguro: seguro && seguro.venceEn >= diaMexico(ahora()) ? presentar(seguro) : null });
  });
}

function registrarSeguroAdmin(router, prisma, { ahora }) {
  router.get("/seguro", async (req, res) => {
    const seguro = await leer(prisma);
    res.json({ ok: true, seguro: presentar(seguro), vencido: seguro !== null && seguro.venceEn < diaMexico(ahora()) });
  });

  router.put("/seguro", async (req, res) => {
    const c = req.body ?? {};
    const datos = {
      aseguradora: leerTexto(c.aseguradora, "la aseguradora", 100),
      poliza: leerTexto(c.poliza, "el número de póliza", 60),
      telefono: leerTelefono(c.telefono),
      venceEn: leerDia(c.venceEn),
      pasos: leerTexto(c.pasos, "qué hacer en un accidente", 1000),
    };
    const seguro = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, "informacion-seguro");
      const anterior = await leer(tx);
      const actual = await tx.informacionSeguro.upsert({ where: { id: 1 }, create: { id: 1, ...datos, actualizadoEn: ahora() }, update: { ...datos, actualizadoEn: ahora() } });
      await auditar(tx, { entidad: "InformacionSeguro", entidadId: 1, accion: anterior ? "EDICION" : "ALTA", valorAnterior: presentar(anterior) ?? undefined, valorNuevo: presentar(actual) });
      return actual;
    });
    res.json({ ok: true, seguro: presentar(seguro), vencido: seguro.venceEn < diaMexico(ahora()) });
  });
}

module.exports = { registrarSeguro, registrarSeguroAdmin };
