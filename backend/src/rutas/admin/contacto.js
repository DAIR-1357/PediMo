// Mensajes del formulario de la página pública: verlos y marcarlos atendidos. Se responde por fuera, por WhatsApp o correo.

const { ErrorEntrada, leerId } = require("../../entrada");
const { auditar } = require("./comun");

const ESTADOS = { PENDIENTE: { atendidoEn: null }, ATENDIDO: { atendidoEn: { not: null } } };
const MAX_LISTA = 200;

function registrarContactoAdmin(router, prisma, { ahora }) {
  // Los pendientes, del más antiguo al más nuevo: así se atienden. Los atendidos, al revés.
  router.get("/contacto", async (req, res) => {
    const { estado = "PENDIENTE" } = req.query;
    if (!Object.hasOwn(ESTADOS, estado)) throw new ErrorEntrada(`estado debe ser ${Object.keys(ESTADOS).join(", ")}`);
    const mensajes = await prisma.mensajeContacto.findMany({
      where: ESTADOS[estado],
      orderBy: { id: estado === "PENDIENTE" ? "asc" : "desc" },
      take: MAX_LISTA,
    });
    res.json({ ok: true, mensajes });
  });

  router.post("/contacto/:id/atender", async (req, res) => {
    const id = leerId(req.params.id, "del mensaje");
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.mensajeContacto.updateMany({ where: { id, atendidoEn: null }, data: { atendidoEn: ahora() } });
      if (count === 0) {
        if (await tx.mensajeContacto.findUnique({ where: { id }, select: { id: true } })) throw new ErrorEntrada("El mensaje ya está atendido", 409);
        throw new ErrorEntrada("Mensaje no encontrado", 404);
      }
      // Sin nombre, teléfono ni texto: son datos personales y el mensaje se borra después.
      await auditar(tx, { entidad: "MensajeContacto", entidadId: id, accion: "ATENDIDO", valorNuevo: { atendido: true } });
    });
    res.json({ ok: true });
  });
}

module.exports = { registrarContactoAdmin };
