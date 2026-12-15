// Fotos de solicitudes y cuentas. Cada consulta de un documento (INE, licencia, póliza) queda en Auditoría.

const { leerUuid } = require("../../entrada");
const { TIPOS_DOCUMENTO, abrirFoto } = require("../../fotos");
const { auditar } = require("./comun");

function registrarFotos(router, prisma) {
  router.get("/fotos/:id", async (req, res) => {
    const { foto, imagen } = await abrirFoto(prisma, { id: leerUuid(req.params.id) });
    const { id, tipo, solicitudId, repartidorId, restauranteId, revisionId } = foto;
    if (TIPOS_DOCUMENTO.includes(tipo)) {
      await auditar(prisma, {
        entidad: "Foto", entidadId: id, accion: "DOCUMENTO CONSULTADO", valorNuevo: { tipo, solicitudId, repartidorId, restauranteId, ...(revisionId !== null && { revisionId }) },
      });
    }
    res.json({ ok: true, imagen });
  });
}

module.exports = { registrarFotos };
